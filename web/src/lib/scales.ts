/**
 * Colour scales and metric definitions for the parcel grid overlay.
 *
 * Directly follows philkas97/remote-sensing-crop-forecast's perceptual encoding rules:
 * - Deviation from field mean (default): OKLCH-balanced diverging Blue<->Red with a
 *   neutral grey midpoint. Red highlights underperforming zones (drainage, salinity,
 *   pest/lodging pockets) once the seasonal signal cancels out.
 * - Absolute value: single-hue sequential ramp with domain fixed across the whole
 *   season so magnitude is never hidden by per-date rescaling.
 */

const SEQUENTIAL = [
  '#cde2fb',
  '#b7d3f6',
  '#9ec5f4',
  '#86b6ef',
  '#6da7ec',
  '#5598e7',
  '#3987e5',
  '#2a78d6',
  '#256abf',
  '#1c5cab',
  '#184f95',
  '#104281',
  '#0d366b',
] as const

/** Red (below mean) <-> neutral grey <-> Blue (above mean), perceptually balanced in OKLCH. */
const DIVERGING = [
  '#621b1a',
  '#892b2a',
  '#b13f3c',
  '#d75853',
  '#ea9a93',
  '#fad6d2',
  '#f0efec',
  '#cde2fb',
  '#86b6ef',
  '#3987e5',
  '#256abf',
  '#184f95',
  '#0d366b',
] as const

export const NO_DATA_FILL = '#4a4a47'

export interface MetricInfo {
  key: string
  label: string
  unit: string
  fallbackDomain: [number, number]
  description: string
}

/**
 * Ordered by forecasting value: LAI and CIre stay responsive after canopy closure
 * (LAI > 3); NDVI is included for comparability with published baselines.
 */
export const METRICS: MetricInfo[] = [
  {
    key: 'lai',
    label: 'LAI',
    unit: 'm²/m²',
    fallbackDomain: [0, 6.5],
    description: 'Leaf area index — physical canopy density. Resists high-biomass saturation.',
  },
  {
    key: 'cire',
    label: 'CIre',
    unit: '',
    fallbackDomain: [0, 7.5],
    description: 'Red-edge chlorophyll index (B08/B05 − 1). Tracks dense tropical canopy N.',
  },
  {
    key: 'ndvi',
    label: 'NDVI',
    unit: '',
    fallbackDomain: [0, 1],
    description: 'Standard greenness (B08−B04)/(B08+B04). Saturates above ~LAI 3.',
  },
  {
    key: 'ndmi',
    label: 'NDMI',
    unit: '',
    fallbackDomain: [-0.3, 0.65],
    description: 'Canopy & paddy moisture index (B08−B11)/(B08+B11). Flags water stress & flooding.',
  },
  {
    key: 'fapar',
    label: 'FAPAR',
    unit: 'fraction',
    fallbackDomain: [0, 1],
    description: 'Fraction of absorbed PAR — physical driver of tropical biomass accumulation.',
  },
]

export function metricInfo(key: string): MetricInfo {
  return METRICS.find((m) => m.key === key) ?? METRICS[0]
}

/** Finite min/max over all cells and all dates in the season (fixed domain). */
export function absoluteDomain(
  values: (number | null)[][],
  fallback: [number, number],
): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const series of values) {
    for (const value of series) {
      if (value === null || !Number.isFinite(value)) continue
      if (value < min) min = value
      if (value > max) max = value
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 1e-6) return fallback
  return [min, max]
}

/** 95th percentile of |deviation| so one anomalous pixel never flattens the ramp. */
export function deviationExtent(deviations: number[]): number {
  const finite = deviations
    .filter((d) => Number.isFinite(d))
    .map(Math.abs)
    .sort((a, b) => a - b)
  if (finite.length === 0) return 1
  const extent = finite[Math.floor(0.95 * (finite.length - 1))]
  return extent < 1e-6 ? 1 : extent
}

function rampColour(ramp: readonly string[], t: number): string {
  const clamped = Math.min(1, Math.max(0, t))
  return ramp[Math.min(ramp.length - 1, Math.round(clamped * (ramp.length - 1)))]
}

export function absoluteColour(value: number, [min, max]: [number, number]): string {
  return rampColour(SEQUENTIAL, (value - min) / (max - min))
}

/**
 * Red = below field mean (negative deviation), Blue = above field mean (positive deviation).
 */
export function deviationColour(deviation: number, extent: number): string {
  return rampColour(DIVERGING, 0.5 * (1 + Math.min(1, Math.max(-1, deviation / extent))))
}

export function legendStops(
  mode: 'absolute' | 'deviation',
  domain: [number, number],
  extent: number,
  steps = 7,
): { colour: string; value: number }[] {
  return Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1)
    if (mode === 'absolute') {
      const value = domain[0] + t * (domain[1] - domain[0])
      return { colour: absoluteColour(value, domain), value }
    }
    const value = -extent + t * 2 * extent
    return { colour: deviationColour(value, extent), value }
  })
}

/** Open on peak canopy among well-observed dates, where spatial differences stand out most. */
export function defaultDateIndex(
  fieldMean: (number | null)[],
  coverageAt: (index: number) => number,
  minCoverage = 0.6,
): number {
  let best = -1
  let bestValue = -Infinity
  for (let i = 0; i < fieldMean.length; i += 1) {
    const value = fieldMean[i]
    if (value === null || !Number.isFinite(value)) continue
    if (coverageAt(i) < minCoverage) continue
    if (value > bestValue) {
      bestValue = value
      best = i
    }
  }
  if (best >= 0) return best

  let fallback = 0
  let bestCoverage = -1
  for (let i = 0; i < fieldMean.length; i += 1) {
    const coverage = coverageAt(i)
    if (coverage > bestCoverage) {
      bestCoverage = coverage
      fallback = i
    }
  }
  return fallback
}

export function precisionFor(span: number): number {
  if (span >= 20) return 0
  if (span >= 2) return 1
  if (span >= 0.2) return 2
  return 3
}
