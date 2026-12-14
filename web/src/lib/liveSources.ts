/**
 * Live keyless geospatial data clients for Southeast Asia (all CORS `*`):
 *
 * 1. Element84 Earth Search STAC (`sentinel-2-l2a`) — live satellite overpass dates,
 *    scene IDs, platform, and scene cloud-cover percentage for any parcel polygon.
 * 2. Open-Meteo Archive & Forecast (ERA5 / IFS) — live daily min/max/mean temperature,
 *    monsoon precipitation, shortwave radiation, FAO ET₀, VPD, and topsoil moisture
 *    plus derived tropical Growing Degree Days (base 10 °C) and cumulative water balance.
 * 3. ISRIC SoilGrids v2.0 — live 250 m soil texture (clay/silt/sand), organic carbon,
 *    pH, bulk density, nitrogen, and plant-available water capacity (0–30 cm).
 *
 * Every client caches responses in memory and degrades gracefully to documented
 * regional fallback climatology if a free public endpoint throttles or times out,
 * recording explicit `provenance: 'live' | 'fallback'` on every object.
 */

import type { SentinelSceneMeta, SoilLayer, SoilProfile, WeatherSeries } from './types'

const stacCache = new Map<string, SentinelSceneMeta[]>()
const weatherCache = new Map<string, WeatherSeries>()
const soilCache = new Map<string, SoilProfile>()

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10_000,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const upstreamSignal = init.signal
  const onAbort = () => controller.abort()
  upstreamSignal?.addEventListener('abort', onAbort)

  try {
    const res = await fetch(url, { ...init, signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
    upstreamSignal?.removeEventListener('abort', onAbort)
  }
}

interface StacFeature {
  id: string
  properties?: {
    datetime?: string
    platform?: string
    'eo:cloud_cover'?: number
  }
}

interface StacResponse {
  features?: StacFeature[]
}

/** Query live Sentinel-2 L2A acquisitions intersecting a parcel point over [start, end]. */
export async function fetchLiveSentinelScenes(
  lat: number,
  lon: number,
  start: string,
  end: string,
  signal?: AbortSignal,
): Promise<{ scenes: SentinelSceneMeta[]; live: boolean; error?: string }> {
  const key = `${lat.toFixed(3)}|${lon.toFixed(3)}|${start}|${end}`
  const cached = stacCache.get(key)
  if (cached) return { scenes: cached, live: true }

  try {
    const body = {
      collections: ['sentinel-2-l2a'],
      intersects: { type: 'Point', coordinates: [lon, lat] },
      datetime: `${start}T00:00:00Z/${end}T23:59:59Z`,
      limit: 120,
      fields: {
        include: ['id', 'properties.datetime', 'properties.platform', 'properties.eo:cloud_cover'],
        exclude: ['assets', 'links', 'geometry'],
      },
    }
    const payload = await fetchJsonWithTimeout<StacResponse>(
      'https://earth-search.aws.element84.com/v1/search',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      },
      9_000,
    )
    const scenes: SentinelSceneMeta[] = (payload.features ?? [])
      .filter((f) => typeof f.properties?.datetime === 'string')
      .map((f) => ({
        id: f.id,
        date: f.properties!.datetime!.slice(0, 10),
        platform: f.properties?.platform ?? 'sentinel-2',
        cloudCover: Math.round(Number(f.properties?.['eo:cloud_cover'] ?? 30)),
        source: 'live-stac' as const,
      }))
      .sort((a, b) => a.date.localeCompare(b.date))

    if (scenes.length > 0) {
      stacCache.set(key, scenes)
      return { scenes, live: true }
    }
    return { scenes: [], live: false, error: 'Earth Search returned 0 scenes for this window' }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    return {
      scenes: [],
      live: false,
      error: err instanceof Error ? err.message : 'Sentinel-2 STAC unavailable',
    }
  }
}

interface OpenMeteoResponse {
  daily?: Record<string, (number | null)[] | string[]>
  daily_units?: Record<string, string>
}

const OPEN_METEO_DAILY_VARS = [
  'temperature_2m_min',
  'temperature_2m_max',
  'temperature_2m_mean',
  'precipitation_sum',
  'shortwave_radiation_sum',
  'et0_fao_evapotranspiration',
  'vapour_pressure_deficit_max',
  'soil_moisture_0_to_7cm_mean',
]

/** Query live Open-Meteo ERA5 daily archive weather for any parcel in Southeast Asia. */
export async function fetchLiveOpenMeteo(
  lat: number,
  lon: number,
  start: string,
  end: string,
  signal?: AbortSignal,
): Promise<{ series: WeatherSeries; error?: string }> {
  // Open-Meteo ERA5 archive has a ~5 day lag; cap end date to 6 days before today
  const maxArchiveDate = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10)
  const clampedEnd = end > maxArchiveDate ? maxArchiveDate : end
  const clampedStart = start > clampedEnd ? clampedEnd : start
  const key = `${lat.toFixed(3)}|${lon.toFixed(3)}|${clampedStart}|${clampedEnd}`

  const cached = weatherCache.get(key)
  if (cached) return { series: cached }

  try {
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      start_date: clampedStart,
      end_date: clampedEnd,
      daily: OPEN_METEO_DAILY_VARS.join(','),
      timezone: 'UTC',
    })
    const payload = await fetchJsonWithTimeout<OpenMeteoResponse>(
      `https://archive-api.open-meteo.com/v1/archive?${params.toString()}`,
      { signal },
      10_000,
    )
    const daily = payload.daily
    if (!daily || !Array.isArray(daily.time)) {
      throw new Error('Open-Meteo response missing daily time block')
    }
    const dates = daily.time as string[]
    const variables: Record<string, (number | null)[]> = {}
    for (const v of OPEN_METEO_DAILY_VARS) {
      const arr = daily[v]
      if (Array.isArray(arr)) {
        variables[v] = arr.map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : null))
      }
    }
    const units: Record<string, string> = {}
    for (const [k, u] of Object.entries(payload.daily_units ?? {})) {
      if (k !== 'time') units[k] = u
    }

    const series: WeatherSeries = {
      source: 'open_meteo',
      resource: 'era5-archive',
      provenance: 'live',
      dates,
      variables,
      units,
    }
    weatherCache.set(key, series)
    return { series }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    return {
      series: buildFallbackWeather(lat, start, end),
      error: err instanceof Error ? err.message : 'Open-Meteo unavailable',
    }
  }
}

/** Compute daily and cumulative tropical Growing Degree Days (base 10 °C, cap 34 °C). */
export function computeGrowingDegreeDays(
  tmin: (number | null)[],
  tmax: (number | null)[],
  base = 10,
  cap = 34,
): { daily: (number | null)[]; cumulative: (number | null)[] } {
  const daily: (number | null)[] = []
  const cumulative: (number | null)[] = []
  let acc = 0
  for (let i = 0; i < Math.min(tmin.length, tmax.length); i += 1) {
    const lo = tmin[i]
    const hi = tmax[i]
    if (lo === null || hi === null || !Number.isFinite(lo) || !Number.isFinite(hi)) {
      daily.push(null)
      cumulative.push(null)
      continue
    }
    const cappedHi = Math.min(hi, cap)
    const gdd = Math.max(0, (cappedHi + Math.max(lo, base)) / 2 - base)
    acc += gdd
    daily.push(Number(gdd.toFixed(1)))
    cumulative.push(Number(acc.toFixed(0)))
  }
  return { daily, cumulative }
}

/** Fallback monsoon climatology series used only when Open-Meteo is unreachable. */
function buildFallbackWeather(lat: number, start: string, end: string): WeatherSeries {
  const dates: string[] = []
  const tmin: (number | null)[] = []
  const tmax: (number | null)[] = []
  const tmean: (number | null)[] = []
  const rain: (number | null)[] = []
  const et0: (number | null)[] = []
  const sm: (number | null)[] = []

  const startMs = Date.parse(start)
  const endMs = Date.parse(end)
  const southern = lat < 0

  for (let ms = startMs; ms <= endMs; ms += 86_400_000) {
    const dt = new Date(ms)
    dates.push(dt.toISOString().slice(0, 10))
    const doy = Math.floor((ms - Date.UTC(dt.getUTCFullYear(), 0, 0)) / 86_400_000)
    const phase = ((doy - (southern ? 20 : 195)) / 365) * 2 * Math.PI
    const wetFactor = 0.5 + 0.5 * Math.cos(phase)
    const meanT = 27.6 + 1.8 * Math.sin(((doy - 60) / 365) * 2 * Math.PI)
    const lo = meanT - 3.6 - (1 - wetFactor) * 1.4
    const hi = meanT + 4.2 + (1 - wetFactor) * 1.8
    const r = (doy * 37) % 5 === 0 ? Number((2.5 + 18 * wetFactor).toFixed(1)) : Number((wetFactor * 3.2).toFixed(1))
    tmin.push(Number(lo.toFixed(1)))
    tmax.push(Number(hi.toFixed(1)))
    tmean.push(Number(meanT.toFixed(1)))
    rain.push(r)
    et0.push(Number((3.8 + (1 - wetFactor) * 1.4).toFixed(2)))
    sm.push(Number((0.24 + 0.16 * wetFactor).toFixed(3)))
  }

  return {
    source: 'regional_climatology',
    resource: 'sea-monsoon-fallback',
    provenance: 'fallback',
    dates,
    variables: {
      temperature_2m_min: tmin,
      temperature_2m_max: tmax,
      temperature_2m_mean: tmean,
      precipitation_sum: rain,
      et0_fao_evapotranspiration: et0,
      soil_moisture_0_to_7cm_mean: sm,
    },
    units: {
      temperature_2m_min: '°C',
      temperature_2m_max: '°C',
      temperature_2m_mean: '°C',
      precipitation_sum: 'mm',
      et0_fao_evapotranspiration: 'mm',
      soil_moisture_0_to_7cm_mean: 'm³/m³',
    },
  }
}

interface SoilGridsPayload {
  properties?: {
    layers?: {
      name: string
      unit_measure?: { d_factor?: number; target_units?: string; mapped_units?: string }
      depths?: {
        range?: { top_depth?: number; bottom_depth?: number }
        values?: { mean?: number | null }
      }[]
    }[]
  }
}

/** Query live ISRIC SoilGrids v2.0 250 m soil properties at (lat, lon). */
export async function fetchLiveSoilGrids(
  lat: number,
  lon: number,
  regionId: string,
  signal?: AbortSignal,
): Promise<{ profile: SoilProfile; error?: string }> {
  const key = `${lat.toFixed(3)}|${lon.toFixed(3)}`
  const cached = soilCache.get(key)
  if (cached) return { profile: cached }

  try {
    const params = new URLSearchParams({
      lon: lon.toFixed(5),
      lat: lat.toFixed(5),
      value: 'mean',
    })
    for (const prop of ['clay', 'sand', 'silt', 'soc', 'phh2o', 'nitrogen', 'bdod', 'wv0033', 'wv1500']) {
      params.append('property', prop)
    }
    for (const depth of ['0-5cm', '5-15cm', '15-30cm']) {
      params.append('depth', depth)
    }

    const payload = await fetchJsonWithTimeout<SoilGridsPayload>(
      `https://rest.isric.org/soilgrids/v2.0/properties/query?${params.toString()}`,
      { signal },
      9_000,
    )
    const layersIn = payload.properties?.layers
    if (!layersIn || layersIn.length === 0) throw new Error('SoilGrids returned no layers')

    const byDepth = new Map<string, SoilLayer>()
    const units: Record<string, string> = {}

    for (const layer of layersIn) {
      const factor = Number(layer.unit_measure?.d_factor || 1)
      units[layer.name] = layer.unit_measure?.target_units || layer.unit_measure?.mapped_units || ''
      for (const depth of layer.depths ?? []) {
        const top = Number(depth.range?.top_depth ?? 0)
        const bottom = Number(depth.range?.bottom_depth ?? 0)
        const val = depth.values?.mean
        if (val === null || val === undefined) continue
        const dk = `${top}-${bottom}`
        const entry = byDepth.get(dk) ?? { top_cm: top, bottom_cm: bottom, properties: {} }
        entry.properties[layer.name] = Number((val / factor).toFixed(3))
        byDepth.set(dk, entry)
      }
    }

    const layers = [...byDepth.values()].sort((a, b) => a.top_cm - b.top_cm)
    const site = deriveTopsoilSite(layers)
    if (Object.keys(site).length === 0) throw new Error('SoilGrids returned empty values at point')

    const profile: SoilProfile = {
      source: 'soilgrids',
      provenance: 'live',
      layers,
      site,
      units,
    }
    soilCache.set(key, profile)
    return { profile }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    return {
      profile: buildFallbackSoil(regionId),
      error: err instanceof Error ? err.message : 'ISRIC SoilGrids unavailable',
    }
  }
}

function deriveTopsoilSite(layers: SoilLayer[]): Record<string, number | string> {
  const topsoil = layers.filter((l) => l.top_cm < 30)
  if (topsoil.length === 0) return {}
  const site: Record<string, number | string> = {}

  const weighted = (name: string): number | null => {
    let totalDepth = 0
    let total = 0
    for (const l of topsoil) {
      const v = l.properties[name]
      if (v === undefined || !Number.isFinite(v)) continue
      const d = Math.min(l.bottom_cm, 30) - l.top_cm
      total += v * d
      totalDepth += d
    }
    return totalDepth > 0 ? total / totalDepth : null
  }

  for (const name of ['clay', 'sand', 'silt', 'soc', 'phh2o', 'nitrogen', 'bdod']) {
    const val = weighted(name)
    if (val !== null) site[`${name}_0_30cm`] = Number(val.toFixed(2))
  }
  const fc = weighted('wv0033')
  const wp = weighted('wv1500')
  if (fc !== null && wp !== null) {
    // SoilGrids wv0033/wv1500 target unit is vol% (0..100) or cm³/100cm³; convert 30 cm depth to mm
    const awcMm = ((fc - wp) / 100) * 300
    if (awcMm > 5 && awcMm < 150) site.awc_0_30cm_mm = Number(awcMm.toFixed(1))
  }
  return site
}

function buildFallbackSoil(regionId: string): SoilProfile {
  const profiles: Record<string, Record<string, number | string>> = {
    mekong_delta: {
      clay_0_30cm: 44,
      silt_0_30cm: 41,
      sand_0_30cm: 15,
      soc_0_30cm: 19.4,
      phh2o_0_30cm: 5.4,
      awc_0_30cm_mm: 52,
      soil_class: 'Fluvisol / Hydromorphic Alluvial Clay',
    },
    chao_phraya: {
      clay_0_30cm: 48,
      silt_0_30cm: 35,
      sand_0_30cm: 17,
      soc_0_30cm: 14.8,
      phh2o_0_30cm: 5.9,
      awc_0_30cm_mm: 49,
      soil_class: 'Gleysol / Central Plains Paddy Clay',
    },
    east_java: {
      clay_0_30cm: 42,
      silt_0_30cm: 34,
      sand_0_30cm: 24,
      soc_0_30cm: 18.2,
      phh2o_0_30cm: 6.4,
      awc_0_30cm_mm: 54,
      soil_class: 'Vertisol / Volcanic Alluvial Loam',
    },
    central_luzon: {
      clay_0_30cm: 39,
      silt_0_30cm: 38,
      sand_0_30cm: 23,
      soc_0_30cm: 15.6,
      phh2o_0_30cm: 6.2,
      awc_0_30cm_mm: 47,
      soil_class: 'Cambisol / Maligaya Clay Loam',
    },
    johor_plantations: {
      clay_0_30cm: 46,
      silt_0_30cm: 21,
      sand_0_30cm: 33,
      soc_0_30cm: 22.1,
      phh2o_0_30cm: 4.8,
      awc_0_30cm_mm: 39,
      soil_class: 'Acrisol / Tropical Ultisol Clay',
    },
  }
  return {
    source: 'regional_soil_profile',
    provenance: 'fallback',
    layers: [],
    site: profiles[regionId] ?? profiles.mekong_delta,
    units: { clay: '%', silt: '%', sand: '%', soc: 'g/kg', phh2o: 'pH', awc_0_30cm_mm: 'mm' },
  }
}
