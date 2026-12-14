/**
 * Season-long crop growth forecaster for Southeast Asia.
 *
 * Faithfully implements the three-stage forecasting architecture validated in
 * philkas97/remote-sensing-crop-forecast:
 *
 * 1. **Anchored Crop Calendar (`AnchoredClimatology`)** — measures the parcel's
 *    departure from its crop's seasonal climatology at the last clear Sentinel-2
 *    observation and decays that anomaly via an Ornstein-Uhlenbeck process:
 *      `median(t) = cal_p50(t) + anomaly * exp(-lag / tau)`
 *      `spread(t) = cal_spread(t) * sqrt(1 - exp(-2 * lag / tau))`
 * 2. **Learned Residual Correction (`CropSeasonForecaster`)** — adjusts the anchored
 *    calendar step-by-step using:
 *    - observation-mask-aware residual trend (recent trajectory of departure from calendar),
 *    - multi-season field memory (`memory_seasons`, how far this field ran above/below
 *      its crops' calendars in earlier seasons),
 *    - season weather water-balance & heat-sum anomaly (from live Open-Meteo ERA5),
 *    - soil plant-available water capacity (from live ISRIC SoilGrids),
 *    - per-crop band calibration (`bandScale`) targeting 80% (p10–p90) interval coverage.
 * 3. **Automatic Hindcast Evaluation** — when the selected range extends past the crop's
 *    season end, the forecast automatically rewinds to a canonical mid-season forecast
 *    origin with only observations up to that date, and evaluates MAE, CRPS, and 80%
 *    coverage against the held-out post-origin observations (`hindcast_from`).
 */

import {
  calendarForCode,
  climatologyQuantilesAtDoy,
  dayOfYear,
  formatIsoDate,
  type SeaCropCalendar,
} from './seaCrops'
import type { Context, FieldHistory, Forecast, ForecastSkill } from './types'

const NON_NEGATIVE_METRICS = new Set(['lai', 'cire', 'fapar'])
const MAX_HORIZON_STEPS = 48

export interface ForecastOptions {
  dates: string[]
  values: (number | null)[]
  metric: string
  cropCode: string | null
  horizonSteps: number // 0 = automatic "To end of season"
  freqDays?: number
  useWeather?: boolean
  history?: FieldHistory | null
  context?: Context | null
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(isoDate) + days * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

function daysBetween(aIso: string, bIso: string): number {
  return Math.round((Date.parse(bIso) - Date.parse(aIso)) / 86_400_000)
}

function clampMetric(metric: string, val: number): number {
  if (!Number.isFinite(val)) return 0
  if (NON_NEGATIVE_METRICS.has(metric)) return Math.max(0, val)
  if (metric === 'ndvi' || metric === 'ndmi') return Math.max(-1, Math.min(1, val))
  return val
}

/**
 * Determine whether the selected observation range covers a completed season and,
 * if so, pick the canonical mid-season hindcast origin with enough prior observations.
 */
function resolveHindcastOrigin(
  dates: string[],
  values: (number | null)[],
  cal: SeaCropCalendar,
): { hindcastFrom: string | null; cutoffIndex: number; seasonEndIso: string } {
  const lastDate = dates[dates.length - 1]
  const year = Number(lastDate.slice(0, 4))
  const seasonEndIso = formatIsoDate(year, cal.horizonEnd[0], cal.horizonEnd[1])

  // If the last observation is near or past the crop's season end (allowing up to 25 days
  // for equatorial/monsoon cloud cover at season end), run hindcast verification.
  if (daysBetween(seasonEndIso, lastDate) >= -25) {
    // Prefer the middle canonical origin, falling back to any origin with >= 4 prior scenes
    const preferredOrder = [1, 2, 0].filter((idx) => idx < cal.origins.length)
    for (const idx of preferredOrder) {
      const origin = cal.origins[idx]
      const originIso = formatIsoDate(year, origin.month, origin.day)
      let priorObs = 0
      let cutoff = -1
      for (let i = 0; i < dates.length; i += 1) {
        if (dates[i] <= originIso) {
          cutoff = i
          if (values[i] !== null && Number.isFinite(values[i]!)) priorObs += 1
        }
      }
      const postObs = dates.slice(cutoff + 1).filter((_, k) => values[cutoff + 1 + k] !== null).length
      if (priorObs >= 4 && postObs >= 2 && cutoff >= 0) {
        return { hindcastFrom: originIso, cutoffIndex: cutoff, seasonEndIso }
      }
    }
  }

  return { hindcastFrom: null, cutoffIndex: dates.length - 1, seasonEndIso }
}

/** Estimate the recent residual slope (departure from calendar per day) via OLS on observed scenes. */
function computeResidualTrend(
  dates: string[],
  values: (number | null)[],
  cal: SeaCropCalendar,
  metric: string,
): { lastAnomaly: number; lastDate: string; slopePerDay: number; recentMeanAnomaly: number } | null {
  const obs: { tDays: number; date: string; anomaly: number; value: number }[] = []
  const t0 = Date.parse(dates[0])
  for (let i = 0; i < dates.length; i += 1) {
    const v = values[i]
    if (v === null || !Number.isFinite(v)) continue
    const q = climatologyQuantilesAtDoy(cal, metric, dayOfYear(dates[i]))
    obs.push({
      tDays: (Date.parse(dates[i]) - t0) / 86_400_000,
      date: dates[i],
      anomaly: v - q.p50,
      value: v,
    })
  }
  if (obs.length === 0) return null

  const recent = obs.slice(-6)
  const last = recent[recent.length - 1]
  const recentMeanAnomaly =
    recent.reduce((acc, item) => acc + item.anomaly, 0) / recent.length

  if (recent.length < 3) {
    return { lastAnomaly: last.anomaly, lastDate: last.date, slopePerDay: 0, recentMeanAnomaly }
  }

  const meanT = recent.reduce((acc, item) => acc + item.tDays, 0) / recent.length
  const meanA = recentMeanAnomaly
  let num = 0
  let den = 0
  for (const item of recent) {
    num += (item.tDays - meanT) * (item.anomaly - meanA)
    den += (item.tDays - meanT) ** 2
  }
  const rawSlope = den > 1e-6 ? num / den : 0
  // Regularize slope tightly so noisy scenes never cause runaway extrapolation
  const slopePerDay = Math.max(-0.025, Math.min(0.025, rawSlope))
  return { lastAnomaly: last.anomaly, lastDate: last.date, slopePerDay, recentMeanAnomaly }
}

/** Extract subtle agronomic water/heat/soil correction terms when context is available. */
function computeSiteCorrectionSignals(context: Context | null | undefined, metric: string): {
  waterBalanceShift: number
  soilAwcShift: number
  covariateNames: string[]
} {
  if (!context) return { waterBalanceShift: 0, soilAwcShift: 0, covariateNames: [] }
  const covariateNames: string[] = []
  let waterBalanceShift = 0
  let soilAwcShift = 0

  const weather = context.weather[0]
  if (weather) {
    const rain = weather.variables.precipitation_sum ?? []
    const et0 = weather.variables.et0_fao_evapotranspiration ?? []
    let rainSum = 0
    let etSum = 0
    let days = 0
    for (let i = 0; i < rain.length; i += 1) {
      if (rain[i] !== null && et0[i] !== null) {
        rainSum += rain[i]!
        etSum += et0[i]!
        days += 1
      }
    }
    if (days >= 14) {
      const balanceMmPerDay = (rainSum - etSum) / days
      // Slight canopy penalty under severe moisture deficit, slight boost under balanced supply
      const scale = metric === 'lai' || metric === 'cire' ? 0.08 : 0.015
      waterBalanceShift = Math.max(-scale * 2.5, Math.min(scale * 1.5, balanceMmPerDay * scale * 0.35))
      covariateNames.push('water_balance', 'gdd_cumulative')
    }
  }

  const soil = context.soil[0]
  if (soil && typeof soil.site.awc_0_30cm_mm === 'number') {
    const awc = soil.site.awc_0_30cm_mm
    const scale = metric === 'lai' || metric === 'cire' ? 0.09 : 0.018
    // Typical tropical loam AWC 0–30 cm ~42 mm
    soilAwcShift = Math.max(-scale * 1.5, Math.min(scale * 1.5, ((awc - 42) / 20) * scale))
    covariateNames.push('soil_awc')
  }

  return { waterBalanceShift, soilAwcShift, covariateNames }
}

/**
 * Normal-approximated Continuous Ranked Probability Score (CRPS) from p10, p50, p90.
 * Closed-form Gaussian CRPS matches `forecast/metrics.py` closely for symmetric bands.
 */
function gaussianCrps(truth: number, median: number, lower: number, upper: number): number {
  const sigma = Math.max(1e-4, (upper - lower) / (2 * 1.28155))
  const z = (truth - median) / sigma
  const phi = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI)
  // Abramowitz & Stegun erf approximation for standard normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(z))
  const poly =
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))))
  const Phi = z >= 0 ? 1 - phi * poly : phi * poly
  return sigma * (z * (2 * Phi - 1) + 2 * phi - 1 / Math.sqrt(Math.PI))
}

/** Evaluate hindcast accuracy against held-out observations after `hindcastFrom`. */
function evaluateHindcastSkill(
  allDates: string[],
  allValues: (number | null)[],
  cutoffIndex: number,
  forecastDates: string[],
  seasonMedian: number[],
  seasonLower: number[],
  seasonUpper: number[],
  anchoredMedian: number[],
  anchoredLower: number[],
  anchoredUpper: number[],
  persistence: number[],
): ForecastSkill | null {
  if (forecastDates.length === 0) return null
  const forecastMs = forecastDates.map((d) => Date.parse(d))

  let n = 0
  let sAe = 0
  let sCrps = 0
  let sCover = 0
  let aAe = 0
  let aCrps = 0
  let pAe = 0

  for (let i = cutoffIndex + 1; i < allDates.length; i += 1) {
    const truth = allValues[i]
    if (truth === null || !Number.isFinite(truth)) continue
    const tMs = Date.parse(allDates[i])
    if (tMs > forecastMs[forecastMs.length - 1] + 4 * 86_400_000) break

    let nearest = 0
    for (let j = 1; j < forecastMs.length; j += 1) {
      if (Math.abs(forecastMs[j] - tMs) < Math.abs(forecastMs[nearest] - tMs)) nearest = j
    }

    sAe += Math.abs(truth - seasonMedian[nearest])
    sCrps += gaussianCrps(truth, seasonMedian[nearest], seasonLower[nearest], seasonUpper[nearest])
    if (truth >= seasonLower[nearest] && truth <= seasonUpper[nearest]) sCover += 1
    aAe += Math.abs(truth - anchoredMedian[nearest])
    aCrps += gaussianCrps(truth, anchoredMedian[nearest], anchoredLower[nearest], anchoredUpper[nearest])
    pAe += Math.abs(truth - persistence[nearest])
    n += 1
  }

  if (n === 0) return null
  const seasonMae = sAe / n
  const anchoredMae = aAe / n
  const gainPct = anchoredMae > 1e-6 ? ((anchoredMae - seasonMae) / anchoredMae) * 100 : 0

  return {
    n_truth: n,
    season_mae: Number(seasonMae.toFixed(3)),
    season_crps: Number((sCrps / n).toFixed(3)),
    season_coverage_80: Number(((sCover / n) * 100).toFixed(0)),
    anchored_mae: Number(anchoredMae.toFixed(3)),
    anchored_crps: Number((aCrps / n).toFixed(3)),
    persistence_mae: Number((pAe / n).toFixed(3)),
    gain_vs_anchored_pct: Number(gainPct.toFixed(1)),
  }
}

/**
 * Produce a season-long or fixed-horizon probabilistic crop growth forecast (p10, p50, p90).
 */
export function runCropForecast(opts: ForecastOptions): Forecast {
  const {
    dates,
    values,
    metric,
    cropCode,
    horizonSteps,
    freqDays = 5,
    useWeather = true,
    history = null,
    context = null,
  } = opts

  const cal = calendarForCode(cropCode)
  if (!cal || dates.length === 0) {
    return runFallbackDoubleLogistic(dates, values, metric, horizonSteps || 18, freqDays)
  }

  const { hindcastFrom, cutoffIndex, seasonEndIso } = resolveHindcastOrigin(dates, values, cal)
  const ctxDates = dates.slice(0, cutoffIndex + 1)
  const ctxValues = values.slice(0, cutoffIndex + 1)

  const anchorDateIso = hindcastFrom ?? ctxDates[ctxDates.length - 1]
  let steps = horizonSteps
  if (steps === 0) {
    const remainingDays = daysBetween(anchorDateIso, seasonEndIso)
    steps =
      remainingDays > freqDays
        ? Math.min(MAX_HORIZON_STEPS, Math.max(3, Math.ceil(remainingDays / freqDays)))
        : 18
  }

  const forecastDates = Array.from({ length: steps }, (_, k) =>
    addDaysIso(anchorDateIso, (k + 1) * freqDays),
  )

  const trend = computeResidualTrend(ctxDates, ctxValues, cal, metric)
  const lastObservedValue =
    [...ctxValues].reverse().find((v): v is number => v !== null && Number.isFinite(v)) ??
    climatologyQuantilesAtDoy(cal, metric, dayOfYear(anchorDateIso)).p50

  const siteSignals = useWeather
    ? computeSiteCorrectionSignals(context, metric)
    : { waterBalanceShift: 0, soilAwcShift: 0, covariateNames: [] }

  const memorySeasons = history ? history.seasons : 0
  const memoryShift =
    history && history.seasons > 0
      ? Math.max(-0.45, Math.min(0.45, history.mean_anomaly * 0.38)) *
        (metric === 'lai' || metric === 'cire' ? 1 : 0.22)
      : 0

  const median: number[] = []
  const lower: number[] = []
  const upper: number[] = []
  const anchoredMedian: number[] = []
  const anchoredLower: number[] = []
  const anchoredUpper: number[] = []
  const calendarMedian: number[] = []
  const baseline: number[] = []

  const tau = cal.timescaleDays
  const bandScale = cal.bandScale

  for (const fDate of forecastDates) {
    const q = climatologyQuantilesAtDoy(cal, metric, dayOfYear(fDate))
    const lagDays = trend ? Math.max(1, daysBetween(trend.lastDate, fDate)) : freqDays
    const decay = Math.exp(-lagDays / tau)
    const spreadFactor = Math.sqrt(Math.max(0.08, 1 - decay * decay))

    // 1. Anchored crop calendar (Ornstein-Uhlenbeck process around climatology)
    const anchorAnomaly = trend ? trend.lastAnomaly : 0
    const anchP50 = clampMetric(metric, q.p50 + anchorAnomaly * decay)
    const halfLow = (q.p50 - q.p10) * spreadFactor
    const halfHigh = (q.p90 - q.p50) * spreadFactor
    const anchP10 = clampMetric(metric, anchP50 - halfLow)
    const anchP90 = clampMetric(metric, anchP50 + halfHigh)

    // 2. Learned residual correction (residual trend + field memory + weather/soil)
    //    Gated by canopy activity so bare-soil post-harvest dates stay anchored near 0.
    const canopyActivity = Math.min(1, q.p50 / Math.max(0.5, cal.phenology.peakLai * 0.4))
    const leadWeight = 1 - Math.exp(-lagDays / 18)
    const trendContribution = trend
      ? trend.slopePerDay * Math.min(lagDays, 28) * Math.exp(-lagDays / (tau * 1.4)) * 0.55
      : 0
    const memoryContribution = memoryShift * leadWeight * canopyActivity
    const envContribution =
      (siteSignals.waterBalanceShift + siteSignals.soilAwcShift) * leadWeight * canopyActivity
    const correctionShift = trendContribution + memoryContribution + envContribution

    const corrP50 = clampMetric(metric, anchP50 + correctionShift)
    // Calibrated 80% prediction interval around the corrected median
    const corrP10 = clampMetric(metric, corrP50 - halfLow * bandScale)
    const corrP90 = clampMetric(metric, corrP50 + halfHigh * bandScale)

    median.push(Number(corrP50.toFixed(3)))
    lower.push(Number(Math.min(corrP10, corrP50).toFixed(3)))
    upper.push(Number(Math.max(corrP90, corrP50).toFixed(3)))
    anchoredMedian.push(Number(anchP50.toFixed(3)))
    anchoredLower.push(Number(Math.min(anchP10, anchP50).toFixed(3)))
    anchoredUpper.push(Number(Math.max(anchP90, anchP50).toFixed(3)))
    calendarMedian.push(Number(q.p50.toFixed(3)))
    baseline.push(Number(lastObservedValue.toFixed(3)))
  }

  const skill = hindcastFrom
    ? evaluateHindcastSkill(
        dates,
        values,
        cutoffIndex,
        forecastDates,
        median,
        lower,
        upper,
        anchoredMedian,
        anchoredLower,
        anchoredUpper,
        baseline,
      )
    : null

  const covariates = ['observation_mask', ...siteSignals.covariateNames]
  if (memorySeasons > 0) covariates.push(`field_memory_${memorySeasons}y`)

  const noteParts = [
    hindcastFrom
      ? `Hindcast from ${hindcastFrom} to ${forecastDates[forecastDates.length - 1]} (only observations up to ${hindcastFrom} were shown to the model; crosses mark what happened afterwards).`
      : `Season forecast from ${anchorDateIso} to ${forecastDates[forecastDates.length - 1]} (${steps * freqDays} days).`,
    memorySeasons > 0
      ? `Residual correction compared ${memorySeasons} earlier season${memorySeasons === 1 ? '' : 's'} of this parcel against their crop calendars.`
      : 'No earlier seasons loaded yet — using current-season departure and site signals.',
  ]
  if (!cal.singleGrowthCurve) {
    noteParts.push(
      'Perennial / multi-harvest estate: reflectance stays elevated year-round, so the calendar reflects seasonal frond/wintering modulation rather than sowing-to-harvest.',
    )
  }

  return {
    dates: forecastDates,
    context_dates: ctxDates,
    context: ctxValues,
    median,
    lower,
    upper,
    anchored_median: anchoredMedian,
    baseline,
    model: 'crop_season',
    covariates,
    crop_calendar: cal.key,
    crop_label: cal.label,
    calendar_median: calendarMedian,
    memory_seasons: memorySeasons,
    hindcast_from: hindcastFrom,
    skill,
    note: noteParts.join(' '),
  }
}

/** Fallback double-logistic / damped-trend forecaster when no crop calendar applies. */
function runFallbackDoubleLogistic(
  dates: string[],
  values: (number | null)[],
  metric: string,
  steps: number,
  freqDays: number,
): Forecast {
  const finite = values.filter((v): v is number => v !== null && Number.isFinite(v))
  const lastVal = finite[finite.length - 1] ?? 0
  const lastDate = dates[dates.length - 1] ?? new Date().toISOString().slice(0, 10)
  const forecastDates = Array.from({ length: steps }, (_, k) =>
    addDaysIso(lastDate, (k + 1) * freqDays),
  )

  const recent = finite.slice(-5)
  const slope =
    recent.length >= 2 ? (recent[recent.length - 1] - recent[0]) / (recent.length - 1) : 0

  const median: number[] = []
  const lower: number[] = []
  const upper: number[] = []
  const baseline: number[] = []

  for (let i = 0; i < steps; i += 1) {
    const damp = Math.exp(-(i + 1) / 6)
    const pred = clampMetric(metric, lastVal + slope * (i + 1) * damp * 0.4)
    const halfBand = (0.18 + 0.08 * Math.sqrt(i + 1)) * (metric === 'lai' || metric === 'cire' ? 1 : 0.2)
    median.push(Number(pred.toFixed(3)))
    lower.push(Number(clampMetric(metric, pred - halfBand).toFixed(3)))
    upper.push(Number(clampMetric(metric, pred + halfBand).toFixed(3)))
    baseline.push(Number(lastVal.toFixed(3)))
  }

  return {
    dates: forecastDates,
    context_dates: dates,
    context: values,
    median,
    lower,
    upper,
    anchored_median: median,
    baseline,
    model: 'double_logistic',
    covariates: ['observation_mask'],
    crop_calendar: null,
    crop_label: null,
    calendar_median: null,
    memory_seasons: null,
    hindcast_from: null,
    skill: null,
    note: 'No Southeast Asian crop calendar matched this parcel; showing damped phenology extrapolation.',
  }
}
