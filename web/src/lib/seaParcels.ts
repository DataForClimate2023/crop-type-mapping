/**
 * Southeast Asia agricultural hubs, parcel polygons, crop rotations, and geometry helpers.
 *
 * Five representative Southeast Asian agricultural basins spanning irrigated paddy deltas,
 * upland cereal/sugar belts, and perennial plantations:
 * 1. Mekong Delta (An Giang, Vietnam) — Triple-crop irrigated paddy rice
 * 2. Chao Phraya Basin (Suphan Buri, Thailand) — Wet/dry paddy rice & sugarcane
 * 3. East Java (Ngawi, Indonesia) — Irrigated rice, maize, soybean & sugarcane
 * 4. Central Luzon (Nueva Ecija, Philippines) — Wet/dry irrigated rice & maize
 * 5. Johor (Kluang, Malaysia) — Oil palm, rubber & cassava (perennial & multi-harvest)
 */

import { calendarForCode } from './seaCrops'
import type { CropYear, Parcel, ParcelCollection, RegionHub } from './types'

export const REGION_HUBS: RegionHub[] = [
  {
    id: 'mekong_delta',
    name: 'Mekong Delta',
    country: 'Vietnam',
    basin: 'An Giang · Thoai Son Plains',
    center: [105.285, 10.285],
    zoom: 14.3,
    description:
      'Canal-irrigated alluvial paddy blocks cycling Winter-Spring (Đông Xuân), Summer-Autumn (Hè Thu), and Autumn-Winter rice.',
    dominantCrops: ['SEA-RICE-WS', 'SEA-RICE-SA', 'SEA-RICE-WET'],
    defaultSeasonRange: { start: '2024-01-01', end: '2024-08-31' },
  },
  {
    id: 'chao_phraya',
    name: 'Chao Phraya Basin',
    country: 'Thailand',
    basin: 'Suphan Buri · Central Plains',
    center: [100.06, 14.68],
    zoom: 14.2,
    description:
      'Irrigated wet- and dry-season paddy rice alongside long-cycle sugarcane and upland cassava blocks.',
    dominantCrops: ['SEA-RICE-WET', 'SEA-RICE-DRY', 'SEA-CANE', 'SEA-CASSAVA'],
    defaultSeasonRange: { start: '2024-05-01', end: '2024-12-15' },
  },
  {
    id: 'east_java',
    name: 'East Java Basin',
    country: 'Indonesia',
    basin: 'Ngawi · Bengawan Solo Plains',
    center: [111.42, -7.465],
    zoom: 14.3,
    description:
      'Volcanic-alluvial irrigated rice rotated with post-rice soybean, grain maize, and sugarcane.',
    dominantCrops: ['SEA-RICE-WET', 'SEA-MAIZE', 'SEA-SOY', 'SEA-CANE'],
    defaultSeasonRange: { start: '2024-04-15', end: '2024-11-30' },
  },
  {
    id: 'central_luzon',
    name: 'Central Luzon',
    country: 'Philippines',
    basin: 'Nueva Ecija · Rice Granary',
    center: [120.895, 15.665],
    zoom: 14.2,
    description:
      'Typhoon-exposed irrigated palay rice paddies and dry-season yellow maize fields in the Central Luzon plain.',
    dominantCrops: ['SEA-RICE-DRY', 'SEA-RICE-WET', 'SEA-MAIZE'],
    defaultSeasonRange: { start: '2024-01-01', end: '2024-11-30' },
  },
  {
    id: 'johor_plantations',
    name: 'Johor Plantations',
    country: 'Malaysia',
    basin: 'Kluang · Equatorial Estates',
    center: [103.385, 2.065],
    zoom: 13.8,
    description:
      'Equatorial oil palm, natural rubber, and cassava blocks — demonstrating multi-harvest perennial crop warnings.',
    dominantCrops: ['SEA-PALM', 'SEA-RUBBER', 'SEA-CASSAVA'],
    defaultSeasonRange: { start: '2024-01-15', end: '2024-12-20' },
  },
]

export function getRegionHub(regionId: string): RegionHub {
  return REGION_HUBS.find((r) => r.id === regionId) ?? REGION_HUBS[0]
}

interface ParcelBlueprint {
  id: string
  dxM: number
  dyM: number
  widthM: number
  heightM: number
  tiltDeg: number
  cropByYearOffset: string[] // cycles across years
  irrigated: boolean
  soilZone: string
  skew?: number
}

const REGION_BLUEPRINTS: Record<string, { province: string; country: string; parcels: ParcelBlueprint[] }> = {
  mekong_delta: {
    province: 'An Giang',
    country: 'Vietnam',
    parcels: [
      { id: 'VN-AG-101', dxM: -360, dyM: 220, widthM: 260, heightM: 185, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WS', 'SEA-RICE-SA', 'SEA-RICE-WS'], irrigated: true, soilZone: 'Alluvial clay-loam (canal head)' },
      { id: 'VN-AG-102', dxM: -70, dyM: 280, widthM: 285, heightM: 195, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-SA', 'SEA-RICE-WS', 'SEA-RICE-SA'], irrigated: true, soilZone: 'Alluvial silt-clay' },
      { id: 'VN-AG-103', dxM: 245, dyM: 345, widthM: 270, heightM: 180, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WS', 'SEA-RICE-WS', 'SEA-RICE-SA'], irrigated: true, soilZone: 'Acid-sulfate fringe (SW corner)' },
      { id: 'VN-AG-104', dxM: -305, dyM: 10, widthM: 275, heightM: 195, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-WS', 'SEA-RICE-SA'], irrigated: true, soilZone: 'Deep hydromorphic clay' },
      { id: 'VN-AG-105', dxM: -10, dyM: 75, widthM: 300, heightM: 205, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WS', 'SEA-RICE-SA', 'SEA-RICE-WS'], irrigated: true, soilZone: 'Alluvial loam · high AWC' },
      { id: 'VN-AG-106', dxM: 305, dyM: 140, widthM: 265, heightM: 190, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-SA', 'SEA-RICE-WET', 'SEA-RICE-WS'], irrigated: true, soilZone: 'Salinity-sensitive lower bund' },
      { id: 'VN-AG-107', dxM: -250, dyM: -215, widthM: 265, heightM: 185, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WS', 'SEA-RICE-SA', 'SEA-RICE-WS'], irrigated: true, soilZone: 'River-levee silt loam' },
      { id: 'VN-AG-108', dxM: 50, dyM: -155, widthM: 290, heightM: 195, tiltDeg: 14, cropByYearOffset: ['SEA-SOY', 'SEA-RICE-WS', 'SEA-RICE-SA'], irrigated: true, soilZone: 'Raised bed clay-loam' },
      { id: 'VN-AG-109', dxM: 355, dyM: -85, widthM: 255, heightM: 185, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-SA', 'SEA-RICE-WS', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Low-lying backswamp clay' },
      { id: 'VN-AG-110', dxM: -590, dyM: -45, widthM: 225, heightM: 230, tiltDeg: 14, cropByYearOffset: ['SEA-RICE-WS', 'SEA-RICE-WS', 'SEA-RICE-SA'], irrigated: true, soilZone: 'Main canal intake loam' },
    ],
  },
  chao_phraya: {
    province: 'Suphan Buri',
    country: 'Thailand',
    parcels: [
      { id: 'TH-SP-201', dxM: -340, dyM: 240, widthM: 270, heightM: 190, tiltDeg: -6, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-DRY', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Chao Phraya heavy clay' },
      { id: 'TH-SP-202', dxM: -30, dyM: 205, widthM: 290, heightM: 195, tiltDeg: -6, cropByYearOffset: ['SEA-RICE-DRY', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Irrigated paddy clay' },
      { id: 'TH-SP-203', dxM: 290, dyM: 170, widthM: 280, heightM: 210, tiltDeg: -6, cropByYearOffset: ['SEA-CANE', 'SEA-CANE', 'SEA-CASSAVA'], irrigated: false, soilZone: 'Upper terrace sandy loam' },
      { id: 'TH-SP-204', dxM: -365, dyM: 10, widthM: 280, heightM: 205, tiltDeg: -6, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Floodplain silty clay' },
      { id: 'TH-SP-205', dxM: -45, dyM: -20, widthM: 310, heightM: 210, tiltDeg: -6, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-DRY', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Central basin clay loam' },
      { id: 'TH-SP-206', dxM: 280, dyM: -65, widthM: 275, heightM: 200, tiltDeg: -6, cropByYearOffset: ['SEA-CASSAVA', 'SEA-CANE', 'SEA-MAIZE'], irrigated: false, soilZone: 'Well-drained upland loam' },
      { id: 'TH-SP-207', dxM: -210, dyM: -250, widthM: 295, heightM: 185, tiltDeg: -6, cropByYearOffset: ['SEA-RICE-DRY', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Canal-fed dark clay' },
      { id: 'TH-SP-208', dxM: 135, dyM: -280, widthM: 290, heightM: 195, tiltDeg: -6, cropByYearOffset: ['SEA-CANE', 'SEA-CANE', 'SEA-CANE'], irrigated: true, soilZone: 'Deep alluvial loam' },
    ],
  },
  east_java: {
    province: 'East Java (Ngawi)',
    country: 'Indonesia',
    parcels: [
      { id: 'ID-EJ-301', dxM: -310, dyM: 210, widthM: 245, heightM: 180, tiltDeg: 8, cropByYearOffset: ['SEA-RICE-WET', 'SEA-SOY', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Volcanic vertisol clay' },
      { id: 'ID-EJ-302', dxM: -20, dyM: 245, widthM: 265, heightM: 185, tiltDeg: 8, cropByYearOffset: ['SEA-MAIZE', 'SEA-RICE-WET', 'SEA-SOY'], irrigated: true, soilZone: 'Andosol-alluvial transition' },
      { id: 'ID-EJ-303', dxM: 275, dyM: 270, widthM: 255, heightM: 180, tiltDeg: 8, cropByYearOffset: ['SEA-SOY', 'SEA-MAIZE', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Fertile silt loam' },
      { id: 'ID-EJ-304', dxM: -280, dyM: -10, widthM: 260, heightM: 190, tiltDeg: 8, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-WET', 'SEA-MAIZE'], irrigated: true, soilZone: 'Bengawan Solo alluvial clay' },
      { id: 'ID-EJ-305', dxM: 20, dyM: 25, widthM: 280, heightM: 195, tiltDeg: 8, cropByYearOffset: ['SEA-RICE-WET', 'SEA-MAIZE', 'SEA-SOY'], irrigated: true, soilZone: 'Irrigated volcanic loam' },
      { id: 'ID-EJ-306', dxM: 315, dyM: 55, widthM: 260, heightM: 190, tiltDeg: 8, cropByYearOffset: ['SEA-CANE', 'SEA-CANE', 'SEA-MAIZE'], irrigated: false, soilZone: 'Deep volcanic clay-loam' },
      { id: 'ID-EJ-307', dxM: -135, dyM: -225, widthM: 275, heightM: 185, tiltDeg: 8, cropByYearOffset: ['SEA-SOY', 'SEA-RICE-WET', 'SEA-MAIZE'], irrigated: true, soilZone: 'Silt-clay bench terrace' },
      { id: 'ID-EJ-308', dxM: 185, dyM: -185, widthM: 270, heightM: 185, tiltDeg: 8, cropByYearOffset: ['SEA-MAIZE', 'SEA-SOY', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Loamy floodplain soil' },
    ],
  },
  central_luzon: {
    province: 'Nueva Ecija',
    country: 'Philippines',
    parcels: [
      { id: 'PH-NE-401', dxM: -320, dyM: 230, widthM: 270, heightM: 190, tiltDeg: -11, cropByYearOffset: ['SEA-RICE-DRY', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Maligaya clay loam' },
      { id: 'PH-NE-402', dxM: -10, dyM: 175, widthM: 295, heightM: 195, tiltDeg: -11, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-DRY', 'SEA-RICE-WET'], irrigated: true, soilZone: 'Quingua silt loam' },
      { id: 'PH-NE-403', dxM: 310, dyM: 115, widthM: 275, heightM: 195, tiltDeg: -11, cropByYearOffset: ['SEA-MAIZE', 'SEA-RICE-DRY', 'SEA-MAIZE'], irrigated: false, soilZone: 'Upland sandy clay loam' },
      { id: 'PH-NE-404', dxM: -365, dyM: -5, widthM: 280, heightM: 200, tiltDeg: -11, cropByYearOffset: ['SEA-RICE-WET', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Pantabangan irrigated clay' },
      { id: 'PH-NE-405', dxM: -50, dyM: -60, widthM: 300, heightM: 205, tiltDeg: -11, cropByYearOffset: ['SEA-RICE-DRY', 'SEA-RICE-WET', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Deep alluvial rice clay' },
      { id: 'PH-NE-406', dxM: 265, dyM: -120, widthM: 265, heightM: 195, tiltDeg: -11, cropByYearOffset: ['SEA-RICE-WET', 'SEA-MAIZE', 'SEA-RICE-DRY'], irrigated: true, soilZone: 'Tail-end irrigation loam' },
      { id: 'PH-NE-407', dxM: -210, dyM: -275, widthM: 285, heightM: 190, tiltDeg: -11, cropByYearOffset: ['SEA-MAIZE', 'SEA-RICE-WET', 'SEA-SOY'], irrigated: false, soilZone: 'Elevated river-terrace loam' },
    ],
  },
  johor_plantations: {
    province: 'Johor (Kluang)',
    country: 'Malaysia',
    parcels: [
      { id: 'MY-JH-501', dxM: -370, dyM: 250, widthM: 340, heightM: 245, tiltDeg: 5, cropByYearOffset: ['SEA-PALM', 'SEA-PALM', 'SEA-PALM'], irrigated: false, soilZone: 'Rengam ultisol clay-loam' },
      { id: 'MY-JH-502', dxM: 20, dyM: 280, widthM: 360, heightM: 255, tiltDeg: 5, cropByYearOffset: ['SEA-PALM', 'SEA-PALM', 'SEA-PALM'], irrigated: false, soilZone: 'Munchong oxisol clay' },
      { id: 'MY-JH-503', dxM: 420, dyM: 300, widthM: 330, heightM: 240, tiltDeg: 5, cropByYearOffset: ['SEA-RUBBER', 'SEA-RUBBER', 'SEA-RUBBER'], irrigated: false, soilZone: 'Granitic upland clay' },
      { id: 'MY-JH-504', dxM: -340, dyM: -45, widthM: 350, heightM: 250, tiltDeg: 5, cropByYearOffset: ['SEA-RUBBER', 'SEA-RUBBER', 'SEA-RUBBER'], irrigated: false, soilZone: 'Sloping lateritic clay' },
      { id: 'MY-JH-505', dxM: 60, dyM: -10, widthM: 360, heightM: 260, tiltDeg: 5, cropByYearOffset: ['SEA-PALM', 'SEA-PALM', 'SEA-PALM'], irrigated: false, soilZone: 'Coastal-inland peat-clay fringe' },
      { id: 'MY-JH-506', dxM: 445, dyM: 20, widthM: 310, heightM: 235, tiltDeg: 5, cropByYearOffset: ['SEA-CASSAVA', 'SEA-MAIZE', 'SEA-CASSAVA'], irrigated: false, soilZone: 'Cleared replanting loam' },
    ],
  },
}

const METERS_PER_DEG_LAT = 111_132.92

export function metersToDegLon(meters: number, latDeg: number): number {
  const cosLat = Math.max(0.01, Math.cos((latDeg * Math.PI) / 180))
  return meters / (111_319.49 * cosLat)
}

export function metersToDegLat(meters: number): number {
  return meters / METERS_PER_DEG_LAT
}

function buildRotatedParcelPolygon(
  centerLon: number,
  centerLat: number,
  dxM: number,
  dyM: number,
  widthM: number,
  heightM: number,
  tiltDeg: number,
): GeoJSON.Polygon {
  const rad = (tiltDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const hw = widthM / 2
  const hh = heightM / 2

  // Subtle agronomic trapezoid taper so fields look like real canal-bounded parcels
  const cornersLocal: [number, number][] = [
    [-hw, -hh],
    [hw * 0.98, -hh * 1.02],
    [hw * 1.01, hh * 0.98],
    [-hw * 0.99, hh * 1.01],
    [-hw, -hh],
  ]

  const ring = cornersLocal.map(([lx, ly]) => {
    const rx = lx * cos - ly * sin + dxM
    const ry = lx * sin + ly * cos + dyM
    return [
      Number((centerLon + metersToDegLon(rx, centerLat)).toFixed(6)),
      Number((centerLat + metersToDegLat(ry)).toFixed(6)),
    ]
  })

  return { type: 'Polygon', coordinates: [ring] }
}

/** Geodesic-approximated polygon area in hectares for WGS84 coordinates. */
export function polygonAreaHa(geometry: GeoJSON.Polygon): number {
  const ring = geometry.coordinates[0]
  if (!ring || ring.length < 4) return 0
  let avgLat = 0
  const n = ring.length - 1
  for (let i = 0; i < n; i += 1) avgLat += ring[i][1]
  avgLat /= n
  const mPerDegLon = 111_319.49 * Math.cos((avgLat * Math.PI) / 180)
  let sum = 0
  for (let i = 0; i < n; i += 1) {
    const [lon1, lat1] = ring[i]
    const [lon2, lat2] = ring[(i + 1) % n]
    const x1 = lon1 * mPerDegLon
    const y1 = lat1 * METERS_PER_DEG_LAT
    const x2 = lon2 * mPerDegLon
    const y2 = lat2 * METERS_PER_DEG_LAT
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2 / 10_000
}

export function polygonBounds(geometry: GeoJSON.Polygon): [number, number, number, number] {
  const ring = geometry.coordinates[0] ?? []
  let minLon = Infinity
  let minLat = Infinity
  let maxLon = -Infinity
  let maxLat = -Infinity
  for (const [lon, lat] of ring) {
    if (lon < minLon) minLon = lon
    if (lat < minLat) minLat = lat
    if (lon > maxLon) maxLon = lon
    if (lat > maxLat) maxLat = lat
  }
  return [minLon, minLat, maxLon, maxLat]
}

export function polygonCentroid(geometry: GeoJSON.Polygon): { lat: number; lon: number } {
  const ring = geometry.coordinates[0] ?? []
  const n = Math.max(1, ring.length - 1)
  let sumLon = 0
  let sumLat = 0
  for (let i = 0; i < n; i += 1) {
    sumLon += ring[i][0]
    sumLat += ring[i][1]
  }
  return { lon: sumLon / n, lat: sumLat / n }
}

/** Generate the parcel GeoJSON collection for a Southeast Asian region and season year. */
export function getParcelsForRegion(regionId: string, year: number): ParcelCollection {
  const hub = getRegionHub(regionId)
  const spec = REGION_BLUEPRINTS[regionId] ?? REGION_BLUEPRINTS.mekong_delta

  const features: Parcel[] = spec.parcels.map((bp) => {
    const geometry = buildRotatedParcelPolygon(
      hub.center[0],
      hub.center[1],
      bp.dxM,
      bp.dyM,
      bp.widthM,
      bp.heightM,
      bp.tiltDeg,
    )
    const cycleIdx = Math.abs(year - 2024) % bp.cropByYearOffset.length
    const cropCode = bp.cropByYearOffset[cycleIdx]
    const cal = calendarForCode(cropCode)!

    return {
      type: 'Feature',
      geometry,
      properties: {
        parcel_id: bp.id,
        region_id: hub.id,
        country: spec.country,
        province: spec.province,
        crop_code: cal.code,
        crop_name: cal.label,
        local_crop_name: cal.localLabel,
        crop_group: cal.group,
        season_cycle: cal.seasonCycle,
        area_ha: Number(polygonAreaHa(geometry).toFixed(2)),
        irrigated: bp.irrigated,
        single_growth_curve: cal.singleGrowthCurve,
        soil_zone: bp.soilZone,
      },
    }
  })

  return {
    type: 'FeatureCollection',
    features,
    year,
    region_id: hub.id,
    attributions: [
      'Basemap: Esri World Imagery / CartoDB Voyager',
      'Satellite catalog: Copernicus Sentinel-2 L2A via Element84 Earth Search STAC',
      'Weather: Open-Meteo ERA5 (CC BY 4.0)',
      'Soil: ISRIC SoilGrids v2.0 (CC BY 4.0)',
    ],
  }
}

/** Build a custom user-drawn parcel anywhere in Southeast Asia. */
export function createCustomParcel(
  ring: [number, number][],
  cropCode: string,
  regionId: string,
): Parcel {
  const closedRing =
    ring.length > 0 &&
    (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1])
      ? [...ring, ring[0]]
      : ring
  const geometry: GeoJSON.Polygon = { type: 'Polygon', coordinates: [closedRing] }
  const cal = calendarForCode(cropCode) ?? calendarForCode('SEA-RICE-WS')!
  const hub = getRegionHub(regionId)
  const center = polygonCentroid(geometry)

  return {
    type: 'Feature',
    geometry,
    properties: {
      parcel_id: `CUSTOM-${Math.abs(Math.round(center.lat * 1000))}-${Math.abs(Math.round(center.lon * 1000))}`,
      region_id: hub.id,
      country: inferSeaCountry(center.lat, center.lon),
      province: `${center.lat.toFixed(3)}°N, ${center.lon.toFixed(3)}°E`,
      crop_code: cal.code,
      crop_name: cal.label,
      local_crop_name: cal.localLabel,
      crop_group: cal.group,
      season_cycle: cal.seasonCycle,
      area_ha: Number(polygonAreaHa(geometry).toFixed(2)),
      irrigated: cal.group === 'paddy_rice',
      single_growth_curve: cal.singleGrowthCurve,
      soil_zone: 'Custom drawn boundary',
      custom: true,
    },
  }
}

function inferSeaCountry(lat: number, lon: number): string {
  if (lat < 0 && lon >= 95 && lon <= 141) return 'Indonesia'
  if (lat >= 1 && lat <= 7.5 && lon >= 99.5 && lon <= 119.5) return 'Malaysia'
  if (lat >= 4.5 && lat <= 21 && lon >= 116.5 && lon <= 127) return 'Philippines'
  if (lat >= 8.5 && lat <= 23.4 && lon >= 102.1 && lon <= 109.5) return 'Vietnam'
  if (lat >= 5.6 && lat <= 20.5 && lon >= 97.3 && lon <= 105.6) return 'Thailand'
  if (lat >= 10.3 && lat <= 14.7 && lon >= 102.3 && lon <= 107.6) return 'Cambodia'
  return 'Southeast Asia'
}

/** Build a realistic multi-year crop rotation history (2019..year) for a parcel. */
export function buildCropRotation(parcel: Parcel, currentYear: number): CropYear[] {
  const spec = REGION_BLUEPRINTS[parcel.properties.region_id]
  const bp = spec?.parcels.find((p) => p.id === parcel.properties.parcel_id)
  const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].filter((y) => y <= currentYear)

  return years.map((y) => {
    const code = bp
      ? bp.cropByYearOffset[Math.abs(y - 2024) % bp.cropByYearOffset.length]
      : parcel.properties.crop_code
    const cal = calendarForCode(code)!
    return {
      year: y,
      crop_code: cal.code,
      crop_name: cal.label,
      season_cycle: cal.seasonCycle,
      crop_group: cal.group,
      area_ha: parcel.properties.area_ha,
      irrigated: parcel.properties.irrigated,
    }
  })
}
