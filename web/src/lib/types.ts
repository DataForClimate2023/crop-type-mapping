/**
 * Domain & wire types for the Southeast Asia parcel-level crop growth forecasting platform.
 * Modeled after philkas97/remote-sensing-crop-forecast and extended for multi-season
 * tropical Southeast Asian agriculture.
 */

export type ColourMode = 'absolute' | 'deviation'
export type BasemapMode = 'ortho' | 'street'
export type DataProvenance = 'live' | 'sample' | 'hybrid'

export interface RegionHub {
  id: string
  name: string
  country: string
  basin: string
  center: [number, number] // [lon, lat]
  zoom: number
  description: string
  dominantCrops: string[]
  defaultSeasonRange: { start: string; end: string }
}

export interface ParcelProperties {
  parcel_id: string
  region_id: string
  country: string
  province: string
  crop_code: string
  crop_name: string
  local_crop_name: string
  crop_group: string
  season_cycle: string
  area_ha: number
  irrigated: boolean
  /**
   * False for perennial / multi-harvest crops (oil palm, rubber) whose reflectance
   * curves lack a single annual sowing-to-harvest arc.
   */
  single_growth_curve: boolean
  soil_zone: string
  custom?: boolean
}

export interface Parcel {
  type: 'Feature'
  geometry: GeoJSON.Polygon
  properties: ParcelProperties
}

export interface ParcelCollection {
  type: 'FeatureCollection'
  features: Parcel[]
  year: number
  region_id: string
  attributions: string[]
}

export interface SentinelSceneMeta {
  id: string
  date: string
  platform: string
  cloudCover: number
  source: 'live-stac' | 'synthetic-schedule'
}

export interface Cell {
  row: number
  col: number
  /** [minLon, minLat, maxLon, maxLat] */
  bounds: [number, number, number, number]
  /** Cell rectangle clipped strictly to the parcel polygon boundary. */
  polygon: number[][][]
  coverage: number
  pixels: number
  /**
   * True when values are nearest-neighbor extrapolated from interior cells because
   * this cell falls within the excluded bund / headland edge buffer.
   */
  extrapolated: boolean
  metrics: Record<string, (number | null)[]>
}

export interface Grid {
  rows: number
  cols: number
  cell_size_m: number
  bounds: [number, number, number, number]
  dates: string[]
  scenes: SentinelSceneMeta[]
  metrics: string[]
  cells: Cell[]
  field_mean: Record<string, (number | null)[]>
  scene_count: number
  usable_scene_count: number
  edge_buffer_m: number
  extrapolated_cells: number
  reflectance_source: DataProvenance
  stac_source: 'live' | 'fallback'
  attributions: string[]
}

export interface ForecastSkill {
  n_truth: number
  season_mae: number
  season_crps: number
  season_coverage_80: number
  anchored_mae: number
  anchored_crps: number
  persistence_mae: number
  gain_vs_anchored_pct: number
}

export interface Forecast {
  dates: string[]
  context_dates: string[]
  context: (number | null)[]
  median: number[]
  lower: number[]
  upper: number[]
  anchored_median: number[]
  baseline: number[]
  model: 'crop_season' | 'crop_calendar' | 'double_logistic'
  covariates: string[]
  crop_calendar: string | null
  crop_label: string | null
  calendar_median: (number | null)[] | null
  memory_seasons: number | null
  hindcast_from: string | null
  skill: ForecastSkill | null
  note: string
}

export interface WeatherSeries {
  source: 'open_meteo' | 'regional_climatology'
  resource: string
  provenance: 'live' | 'fallback'
  dates: string[]
  variables: Record<string, (number | null)[]>
  units: Record<string, string>
}

export interface SoilLayer {
  top_cm: number
  bottom_cm: number
  properties: Record<string, number>
}

export interface SoilProfile {
  source: 'soilgrids' | 'regional_soil_profile'
  provenance: 'live' | 'fallback'
  layers: SoilLayer[]
  site: Record<string, number | string>
  units: Record<string, string>
}

export interface CropYear {
  year: number
  crop_code: string
  crop_name: string
  season_cycle: string
  crop_group: string
  area_ha: number
  irrigated: boolean
}

export interface Context {
  lat: number
  lon: number
  weather: WeatherSeries[]
  soil: SoilProfile[]
  crops: CropYear[]
  derived: Record<string, (number | null)[]>
  errors: Record<string, string>
  attributions: string[]
}

export interface FieldHistory {
  lat: number
  lon: number
  metric: string
  dates: string[]
  values: (number | null)[]
  crops: Record<string, string>
  seasons: number
  mean_anomaly: number
  attributions: string[]
}
