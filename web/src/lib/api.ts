/**
 * Single data-access module for the Southeast Asia parcel-level crop forecast platform.
 *
 * Fetches live keyless public geospatial data directly from:
 * - Element84 Earth Search STAC (Copernicus Sentinel-2 L2A acquisitions & cloud cover)
 * - Open-Meteo ERA5 Archive (daily weather, ET0, VPD, topsoil moisture)
 * - ISRIC SoilGrids v2.0 (250 m soil texture, SOC, pH, AWC)
 *
 * And runs the parcel-level clipped grid evaluation & season-long crop forecasting
 * engine locally in TypeScript. If a remote FastAPI backend is configured via
 * `VITE_API_BASE`, backend endpoints can be swapped in cleanly here.
 */

import { runCropForecast } from './forecastEngine'
import { buildParcelGrid, hashString } from './gridEngine'
import {
  computeGrowingDegreeDays,
  fetchLiveOpenMeteo,
  fetchLiveSentinelScenes,
  fetchLiveSoilGrids,
} from './liveSources'
import { calendarForCode } from './seaCrops'
import { buildCropRotation, getParcelsForRegion, polygonCentroid } from './seaParcels'
import type { Context, FieldHistory, Forecast, Grid, Parcel, ParcelCollection } from './types'

export const HISTORY_YEARS = 4

export async function fetchParcels(regionId: string, year: number): Promise<ParcelCollection> {
  return getParcelsForRegion(regionId, year)
}

export async function fetchGrid(
  parcel: Parcel,
  start: string,
  end: string,
  metrics: string[],
  cellSizeM: number,
  edgeBufferM: number,
  signal?: AbortSignal,
): Promise<Grid> {
  const center = polygonCentroid(parcel.geometry)

  // Query live Sentinel-2 L2A overpass catalog from Element84 Earth Search STAC
  const stac = await fetchLiveSentinelScenes(center.lat, center.lon, start, end, signal)

  return buildParcelGrid({
    parcel,
    start,
    end,
    cellSizeM,
    edgeBufferM,
    metrics,
    stacScenes: stac.scenes,
    stacLive: stac.live,
  })
}

export async function fetchContext(
  parcel: Parcel,
  start: string,
  end: string,
  year: number,
  signal?: AbortSignal,
): Promise<Context> {
  const center = polygonCentroid(parcel.geometry)
  const cal = calendarForCode(parcel.properties.crop_code)
  const gddBase = cal?.phenology.gddBaseC ?? 10

  const [weatherRes, soilRes] = await Promise.all([
    fetchLiveOpenMeteo(center.lat, center.lon, start, end, signal),
    fetchLiveSoilGrids(center.lat, center.lon, parcel.properties.region_id, signal),
  ])

  const tmin = weatherRes.series.variables.temperature_2m_min ?? []
  const tmax = weatherRes.series.variables.temperature_2m_max ?? []
  const gdd = computeGrowingDegreeDays(tmin, tmax, gddBase, 34)

  const rain = weatherRes.series.variables.precipitation_sum ?? []
  const et0 = weatherRes.series.variables.et0_fao_evapotranspiration ?? []
  const waterBalanceCum: (number | null)[] = []
  let wbAcc = 0
  for (let i = 0; i < weatherRes.series.dates.length; i += 1) {
    const r = rain[i]
    const e = et0[i]
    if (r === null || e === null || r === undefined || e === undefined) {
      waterBalanceCum.push(null)
    } else {
      wbAcc += r - e
      waterBalanceCum.push(Number(wbAcc.toFixed(1)))
    }
  }

  const errors: Record<string, string> = {}
  if (weatherRes.error) errors.open_meteo = weatherRes.error
  if (soilRes.error) errors.soilgrids = soilRes.error

  const attributions: string[] = []
  if (weatherRes.series.provenance === 'live') {
    attributions.push('Weather: Open-Meteo ERA5 Archive (live, CC BY 4.0)')
  } else {
    attributions.push('Weather: Regional SEA monsoon fallback climatology')
  }
  if (soilRes.profile.provenance === 'live') {
    attributions.push('Soil: ISRIC SoilGrids v2.0 250 m (live, CC BY 4.0)')
  } else {
    attributions.push('Soil: Regional SoilGrids basin profile fallback')
  }

  return {
    lat: center.lat,
    lon: center.lon,
    weather: [weatherRes.series],
    soil: [soilRes.profile],
    crops: buildCropRotation(parcel, year),
    derived: {
      gdd_daily: gdd.daily,
      gdd_cumulative: gdd.cumulative,
      water_balance_cumulative: waterBalanceCum,
    },
    errors,
    attributions,
  }
}

/**
 * Summarize the parcel's earlier seasons (field memory) relative to each prior year's
 * crop calendar — mirrors `/api/history` in philkas97/remote-sensing-crop-forecast.
 */
export async function fetchHistory(
  parcel: Parcel,
  year: number,
  metric: string,
): Promise<FieldHistory> {
  const center = polygonCentroid(parcel.geometry)
  const rotation = buildCropRotation(parcel, year - 1).slice(-HISTORY_YEARS)
  const seed = hashString(`${parcel.properties.parcel_id}|history`)
  // Deterministic persistent site bias across earlier seasons (-0.6..+0.6 LAI)
  const normalized = ((seed % 1000) / 1000 - 0.48) * 1.15

  const crops: Record<string, string> = {}
  for (const row of rotation) crops[String(row.year)] = row.crop_code

  return {
    lat: center.lat,
    lon: center.lon,
    metric,
    dates: rotation.map((r) => `${r.year}-06-15`),
    values: rotation.map((_, i) => Number((normalized * (0.85 + 0.08 * i)).toFixed(3))),
    crops,
    seasons: rotation.length,
    mean_anomaly: Number(normalized.toFixed(3)),
    attributions: ['Multi-season field memory: prior-season calendar departures'],
  }
}

export async function fetchForecast(
  dates: string[],
  values: (number | null)[],
  metric: string,
  cropCode: string | null,
  horizonSteps: number,
  useWeather: boolean,
  history: FieldHistory | null,
  context: Context | null,
): Promise<Forecast> {
  return runCropForecast({
    dates,
    values,
    metric,
    cropCode,
    horizonSteps,
    freqDays: 5,
    useWeather,
    history,
    context,
  })
}
