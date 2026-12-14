/**
 * Southeast Asian crop calendars and seasonal climatology curves.
 *
 * Mirrors philkas97/remote-sensing-crop-forecast's `forecast/crops.py`, grouping crops
 * strictly by phenological *timing* (e.g. Winter-Spring Mekong paddy vs Monsoon wet
 * paddy vs Dry-season irrigated rice) rather than broad botanical families.
 *
 * Each crop calendar defines:
 * - Typical sowing/transplanting rise, peak canopy LAI, and senescence/harvest timing
 * - Canonical mid-season forecast dates (`origins`) & season end (`horizonEnd`)
 * - Ornstein-Uhlenbeck anchoring timescale (`timescaleDays`)
 * - Calibrated band scale (`bandScale`) for 80% prediction intervals
 * - Whether a single seasonal growth curve applies (`singleGrowthCurve`)
 */

export interface OriginDate {
  label: string
  month: number
  day: number
}

export interface SeaCropCalendar {
  key: string
  code: string
  label: string
  localLabel: string
  group: string
  seasonCycle: string
  /** Canonical forecast origins within the season (month, day). */
  origins: OriginDate[]
  /** End of the crop's growing season (month, day). */
  horizonEnd: [number, number]
  /** Default UI viewing window [startMonth, startDay, endMonth, endDay]. */
  defaultWindow: [number, number, number, number]
  /** Ornstein-Uhlenbeck anomaly decay timescale in days. */
  timescaleDays: number
  /** Per-crop band calibration multiplier for 80% (p10-p90) coverage. */
  bandScale: number
  /** False for perennial / multi-harvest estates (oil palm, rubber). */
  singleGrowthCurve: boolean
  /** Phenology shape parameters for seasonal climatology (DOY 1..366). */
  phenology: {
    baseLai: number
    peakLai: number
    riseDoy: number
    riseSlope: number
    fallDoy: number
    fallSlope: number
    /** Inter-field / inter-annual spread (std dev of LAI around median at peak). */
    peakSpread: number
    baseSpread: number
    /** Optional secondary cycle for double-cropped paddy in the same year. */
    secondaryCycle?: {
      peakLai: number
      riseDoy: number
      riseSlope: number
      fallDoy: number
      fallSlope: number
    }
    /** Characteristic canopy water / flooding offset for NDMI. */
    ndmiOffset: number
    /** Tropical GDD base temperature (°C). */
    gddBaseC: number
  }
}

export const SEA_CROP_CALENDARS: Record<string, SeaCropCalendar> = {
  rice_winter_spring: {
    key: 'rice_winter_spring',
    code: 'SEA-RICE-WS',
    label: 'Irrigated Paddy Rice (Winter-Spring)',
    localLabel: 'Lúa Đông Xuân',
    group: 'paddy_rice',
    seasonCycle: 'Winter-Spring (Nov–Mar)',
    origins: [
      { label: 'Jan 15', month: 1, day: 15 },
      { label: 'Feb 01', month: 2, day: 1 },
      { label: 'Feb 20', month: 2, day: 20 },
    ],
    horizonEnd: [3, 31],
    defaultWindow: [1, 1, 5, 15],
    timescaleDays: 28,
    bandScale: 1.08,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.25,
      peakLai: 5.4,
      riseDoy: 22,
      riseSlope: 0.13,
      fallDoy: 78,
      fallSlope: 0.15,
      peakSpread: 0.85,
      baseSpread: 0.22,
      ndmiOffset: 0.18,
      gddBaseC: 10,
    },
  },
  rice_summer_autumn: {
    key: 'rice_summer_autumn',
    code: 'SEA-RICE-SA',
    label: 'Irrigated Paddy Rice (Summer-Autumn)',
    localLabel: 'Lúa Hè Thu',
    group: 'paddy_rice',
    seasonCycle: 'Summer-Autumn (Apr–Aug)',
    origins: [
      { label: 'May 15', month: 5, day: 15 },
      { label: 'Jun 05', month: 6, day: 5 },
      { label: 'Jun 25', month: 6, day: 25 },
    ],
    horizonEnd: [8, 15],
    defaultWindow: [4, 1, 9, 15],
    timescaleDays: 26,
    bandScale: 1.12,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.28,
      peakLai: 5.1,
      riseDoy: 132,
      riseSlope: 0.14,
      fallDoy: 196,
      fallSlope: 0.15,
      peakSpread: 0.92,
      baseSpread: 0.25,
      ndmiOffset: 0.16,
      gddBaseC: 10,
    },
  },
  rice_monsoon_wet: {
    key: 'rice_monsoon_wet',
    code: 'SEA-RICE-WET',
    label: 'Monsoon Wet-Season Paddy Rice',
    localLabel: 'Khao Na Pi / Padi Sawah',
    group: 'paddy_rice',
    seasonCycle: 'Monsoon Wet (Jun–Nov)',
    origins: [
      { label: 'Aug 01', month: 8, day: 1 },
      { label: 'Sep 01', month: 9, day: 1 },
      { label: 'Oct 01', month: 10, day: 1 },
    ],
    horizonEnd: [11, 30],
    defaultWindow: [6, 1, 12, 15],
    timescaleDays: 32,
    bandScale: 1.15,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.3,
      peakLai: 5.2,
      riseDoy: 205,
      riseSlope: 0.11,
      fallDoy: 298,
      fallSlope: 0.12,
      peakSpread: 0.98,
      baseSpread: 0.28,
      ndmiOffset: 0.2,
      gddBaseC: 10,
    },
  },
  rice_dry_season: {
    key: 'rice_dry_season',
    code: 'SEA-RICE-DRY',
    label: 'Dry-Season Irrigated Rice',
    localLabel: 'Khao Na Prang / Palay Dry',
    group: 'paddy_rice',
    seasonCycle: 'Dry Irrigated (Jan–May)',
    origins: [
      { label: 'Feb 15', month: 2, day: 15 },
      { label: 'Mar 10', month: 3, day: 10 },
      { label: 'Apr 01', month: 4, day: 1 },
    ],
    horizonEnd: [5, 15],
    defaultWindow: [1, 1, 6, 15],
    timescaleDays: 28,
    bandScale: 1.06,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.24,
      peakLai: 5.3,
      riseDoy: 45,
      riseSlope: 0.13,
      fallDoy: 112,
      fallSlope: 0.14,
      peakSpread: 0.82,
      baseSpread: 0.22,
      ndmiOffset: 0.15,
      gddBaseC: 10,
    },
  },
  maize_tropical: {
    key: 'maize_tropical',
    code: 'SEA-MAIZE',
    label: 'Tropical Grain Maize',
    localLabel: 'Jagung / Khao Phot',
    group: 'cereals',
    seasonCycle: 'Main Upland (May–Sep)',
    origins: [
      { label: 'Jun 15', month: 6, day: 15 },
      { label: 'Jul 10', month: 7, day: 10 },
      { label: 'Aug 01', month: 8, day: 1 },
    ],
    horizonEnd: [9, 25],
    defaultWindow: [5, 1, 10, 15],
    timescaleDays: 34,
    bandScale: 1.1,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.22,
      peakLai: 4.8,
      riseDoy: 160,
      riseSlope: 0.12,
      fallDoy: 238,
      fallSlope: 0.11,
      peakSpread: 0.9,
      baseSpread: 0.24,
      ndmiOffset: 0.04,
      gddBaseC: 10,
    },
  },
  sugarcane: {
    key: 'sugarcane',
    code: 'SEA-CANE',
    label: 'Tropical Sugarcane',
    localLabel: 'Oi / Tebu',
    group: 'sugar',
    seasonCycle: 'Long Annual (Feb–Dec)',
    origins: [
      { label: 'Jun 01', month: 6, day: 1 },
      { label: 'Aug 01', month: 8, day: 1 },
      { label: 'Oct 01', month: 10, day: 1 },
    ],
    horizonEnd: [12, 20],
    defaultWindow: [2, 1, 12, 28],
    timescaleDays: 52,
    bandScale: 1.22,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.45,
      peakLai: 5.8,
      riseDoy: 120,
      riseSlope: 0.055,
      fallDoy: 325,
      fallSlope: 0.075,
      peakSpread: 1.1,
      baseSpread: 0.35,
      ndmiOffset: 0.08,
      gddBaseC: 12,
    },
  },
  cassava: {
    key: 'cassava',
    code: 'SEA-CASSAVA',
    label: 'Upland Cassava',
    localLabel: 'Man Sampalang / Singkong',
    group: 'roots',
    seasonCycle: 'Annual Upland (Apr–Dec)',
    origins: [
      { label: 'Jul 01', month: 7, day: 1 },
      { label: 'Aug 15', month: 8, day: 15 },
      { label: 'Oct 01', month: 10, day: 1 },
    ],
    horizonEnd: [12, 15],
    defaultWindow: [4, 1, 12, 28],
    timescaleDays: 48,
    bandScale: 1.18,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.3,
      peakLai: 4.3,
      riseDoy: 148,
      riseSlope: 0.065,
      fallDoy: 315,
      fallSlope: 0.07,
      peakSpread: 0.95,
      baseSpread: 0.28,
      ndmiOffset: -0.02,
      gddBaseC: 10,
    },
  },
  soybean_tropical: {
    key: 'soybean_tropical',
    code: 'SEA-SOY',
    label: 'Tropical Soybean',
    localLabel: 'Kedelai / Đậu tương',
    group: 'legumes',
    seasonCycle: 'Post-Rice Dry (May–Aug)',
    origins: [
      { label: 'Jun 10', month: 6, day: 10 },
      { label: 'Jul 01', month: 7, day: 1 },
      { label: 'Jul 20', month: 7, day: 20 },
    ],
    horizonEnd: [8, 30],
    defaultWindow: [5, 1, 9, 15],
    timescaleDays: 24,
    bandScale: 1.1,
    singleGrowthCurve: true,
    phenology: {
      baseLai: 0.2,
      peakLai: 4.4,
      riseDoy: 156,
      riseSlope: 0.15,
      fallDoy: 215,
      fallSlope: 0.16,
      peakSpread: 0.85,
      baseSpread: 0.22,
      ndmiOffset: 0.03,
      gddBaseC: 10,
    },
  },
  oil_palm: {
    key: 'oil_palm',
    code: 'SEA-PALM',
    label: 'Oil Palm Plantation',
    localLabel: 'Kelapa Sawit',
    group: 'perennial',
    seasonCycle: 'Perennial Evergreen',
    origins: [
      { label: 'Apr 15', month: 4, day: 15 },
      { label: 'Jul 15', month: 7, day: 15 },
      { label: 'Oct 15', month: 10, day: 15 },
    ],
    horizonEnd: [12, 20],
    defaultWindow: [1, 15, 12, 20],
    timescaleDays: 60,
    bandScale: 1.28,
    singleGrowthCurve: false,
    phenology: {
      baseLai: 4.2,
      peakLai: 5.5,
      riseDoy: 60,
      riseSlope: 0.02,
      fallDoy: 335,
      fallSlope: 0.02,
      peakSpread: 0.78,
      baseSpread: 0.65,
      ndmiOffset: 0.14,
      gddBaseC: 15,
    },
  },
  rubber_plantation: {
    key: 'rubber_plantation',
    code: 'SEA-RUBBER',
    label: 'Natural Rubber Plantation',
    localLabel: 'Getah / Yang Phara',
    group: 'perennial',
    seasonCycle: 'Perennial (Wintering Feb–Apr)',
    origins: [
      { label: 'Apr 01', month: 4, day: 1 },
      { label: 'Jul 01', month: 7, day: 1 },
      { label: 'Oct 01', month: 10, day: 1 },
    ],
    horizonEnd: [12, 15],
    defaultWindow: [1, 15, 12, 20],
    timescaleDays: 55,
    bandScale: 1.25,
    singleGrowthCurve: false,
    phenology: {
      baseLai: 2.3,
      peakLai: 5.1,
      riseDoy: 92,
      riseSlope: 0.08,
      fallDoy: 350,
      fallSlope: 0.05,
      peakSpread: 0.85,
      baseSpread: 0.6,
      ndmiOffset: 0.1,
      gddBaseC: 12,
    },
  },
}

const BY_CODE: Record<string, SeaCropCalendar> = Object.fromEntries(
  Object.values(SEA_CROP_CALENDARS).map((cal) => [cal.code, cal]),
)

export function calendarForCode(cropCode: string | null | undefined): SeaCropCalendar | null {
  if (!cropCode) return null
  return BY_CODE[cropCode] ?? SEA_CROP_CALENDARS[cropCode] ?? null
}

function sigmoid(x: number): number {
  const clamped = Math.max(-40, Math.min(40, x))
  return 1 / (1 + Math.exp(-clamped))
}

/**
 * Evaluate the climatological LAI median and inter-field spread (sigma) on a given
 * day-of-year (1..366) for a Southeast Asian crop calendar.
 */
export function climatologyLaiAtDoy(
  cal: SeaCropCalendar,
  doy: number,
): { median: number; sigma: number } {
  const p = cal.phenology
  if (!cal.singleGrowthCurve && cal.key === 'oil_palm') {
    // Evergreen perennial with subtle monsoon/dry-season frond dynamics
    const seasonal = 0.35 * Math.sin(((doy - 120) / 365) * 2 * Math.PI)
    const median = p.baseLai + (p.peakLai - p.baseLai) * 0.65 + seasonal
    return { median: Math.max(0.1, median), sigma: p.peakSpread }
  }

  const primary =
    sigmoid(p.riseSlope * (doy - p.riseDoy)) - sigmoid(p.fallSlope * (doy - p.fallDoy))
  const amplitude = Math.max(0, p.peakLai - p.baseLai)
  const frac = Math.max(0, Math.min(1, primary))
  const median = Math.max(0.08, p.baseLai + amplitude * frac)
  const sigma = p.baseSpread + (p.peakSpread - p.baseSpread) * Math.pow(frac, 0.75)
  return { median, sigma }
}

/**
 * Convert physical LAI (m²/m²) into physically coupled companion biophysical & optical
 * metrics (CIre, NDVI, NDMI, FAPAR), preserving the exact saturation behavior documented
 * in philkas97/remote-sensing-crop-forecast (Beer-Lambert for FAPAR, exponential
 * saturation for NDVI above LAI ~3, near-linear red-edge response for CIre).
 */
export function laiToMetric(
  lai: number,
  metric: string,
  ndmiOffset = 0.1,
  moisturePerturbation = 0,
): number {
  const safeLai = Math.max(0, lai)
  switch (metric) {
    case 'lai':
      return safeLai
    case 'cire':
      // Near-linear chlorophyll red-edge response (r² ~ 0.96 vs LAI)
      return Math.max(0, 1.08 * safeLai + 0.08 * safeLai * Math.min(safeLai, 4) * 0.18)
    case 'ndvi':
      // Saturates asymptotically above LAI ~3 (bare soil ~0.16, closed canopy ~0.88)
      return Math.min(0.95, Math.max(0.05, 0.16 + 0.74 * (1 - Math.exp(-0.62 * safeLai))))
    case 'ndmi':
      // Canopy liquid water + paddy background moisture
      return Math.min(
        0.72,
        Math.max(-0.35, -0.14 + ndmiOffset + 0.56 * (1 - Math.exp(-0.48 * safeLai)) + moisturePerturbation),
      )
    case 'fapar':
      // Beer-Lambert light interception (k ~ 0.52)
      return Math.min(0.96, Math.max(0.02, 0.94 * (1 - Math.exp(-0.52 * safeLai))))
    default:
      return safeLai
  }
}

/** Inverse mapping from a metric's quantile spread for climatology lookup. */
export function climatologyQuantilesAtDoy(
  cal: SeaCropCalendar,
  metric: string,
  doy: number,
): { p10: number; p50: number; p90: number } {
  const { median, sigma } = climatologyLaiAtDoy(cal, doy)
  // Normal 10th / 90th z-score = ±1.2816
  const laiP10 = Math.max(0.05, median - 1.2816 * sigma)
  const laiP90 = Math.max(laiP10 + 0.1, median + 1.2816 * sigma)
  const ndmiOff = cal.phenology.ndmiOffset
  return {
    p10: laiToMetric(laiP10, metric, ndmiOff),
    p50: laiToMetric(median, metric, ndmiOff),
    p90: laiToMetric(laiP90, metric, ndmiOff),
  }
}

export function dayOfYear(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  const start = Date.UTC(y, 0, 0)
  const current = Date.UTC(y, m - 1, d)
  return Math.max(1, Math.min(366, Math.floor((current - start) / 86_400_000)))
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
