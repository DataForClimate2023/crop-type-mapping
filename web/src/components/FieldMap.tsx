/**
 * MapLibre GL JS parcel & within-field evaluation grid map for Southeast Asia.
 *
 * Uses Esri World Imagery (sub-metre orthophoto) by default so within-field colour
 * patterns are immediately interpretable against canals, bunds, headlands, and crop rows.
 * Also supports drawing custom parcel polygons anywhere in Southeast Asia.
 */

import {
  GeoJSONSource,
  Map as MapLibreMap,
  NavigationControl,
  RasterTileSource,
  ScaleControl,
  type LngLatBoundsLike,
  type MapMouseEvent,
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useMemo, useRef } from 'react'

import { NO_DATA_FILL, absoluteColour, deviationColour } from '../lib/scales'
import type {
  BasemapMode,
  Cell,
  ColourMode,
  Grid,
  Parcel,
  ParcelCollection,
} from '../lib/types'

const ORTHOPHOTO =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const STREET =
  'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{y}/{x}.png'

const MAX_OUTLINED_CELLS = 420

interface Props {
  center: [number, number]
  zoom: number
  parcels: ParcelCollection | null
  customParcels: Parcel[]
  selectedParcel: Parcel | null
  grid: Grid | null
  dateIndex: number
  metric: string
  colourMode: ColourMode
  absoluteDomain: [number, number]
  deviationExtent: number
  fieldMeanOnDate: number | null
  selectedCell: Cell | null
  basemap: BasemapMode
  drawingMode: boolean
  draftVertices: [number, number][]
  onAddDraftVertex: (coord: [number, number]) => void
  onSelectParcel: (parcel: Parcel) => void
  onSelectCell: (cell: Cell | null) => void
}

export function FieldMap({
  center,
  zoom,
  parcels,
  customParcels,
  selectedParcel,
  grid,
  dateIndex,
  metric,
  colourMode,
  absoluteDomain,
  deviationExtent,
  fieldMeanOnDate,
  selectedCell,
  basemap,
  drawingMode,
  draftVertices,
  onAddDraftVertex,
  onSelectParcel,
  onSelectCell,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const ready = useRef(false)

  const stateRef = useRef({
    drawingMode,
    onAddDraftVertex,
    onSelectParcel,
    onSelectCell,
    allParcels: [] as Parcel[],
  })

  const allParcels = useMemo(
    () => [...(parcels?.features ?? []), ...customParcels],
    [parcels, customParcels],
  )

  stateRef.current = {
    drawingMode,
    onAddDraftVertex,
    onSelectParcel,
    onSelectCell,
    allParcels,
  }

  useEffect(() => {
    if (!container.current || map.current) return

    const instance = new MapLibreMap({
      container: container.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: 'raster',
            tiles: [ORTHOPHOTO],
            tileSize: 256,
            maxzoom: 19,
            attribution: 'Esri World Imagery · Copernicus Sentinel-2 · Open-Meteo · SoilGrids',
          },
        },
        layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
      },
      center,
      zoom,
      maxZoom: 19,
      minZoom: 4,
    })

    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    instance.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')

    instance.on('load', () => {
      instance.addSource('parcels', { type: 'geojson', data: emptyCollection() })
      instance.addSource('grid', { type: 'geojson', data: emptyCollection() })
      instance.addSource('draft', { type: 'geojson', data: emptyCollection() })

      // Parcel outlines underneath the evaluation grid
      instance.addLayer({
        id: 'parcel-fill',
        type: 'fill',
        source: 'parcels',
        paint: {
          'fill-color': '#ffffff',
          'fill-opacity': 0.1,
        },
      })
      instance.addLayer({
        id: 'parcel-line',
        type: 'line',
        source: 'parcels',
        paint: {
          'line-color': '#ffffff',
          'line-width': 1.4,
          'line-opacity': 0.85,
        },
      })
      instance.addLayer({
        id: 'parcel-selected',
        type: 'line',
        source: 'parcels',
        filter: ['==', ['get', 'parcel_id'], '__none__'],
        paint: {
          'line-color': '#ffffff',
          'line-width': 3,
        },
      })

      // Within-field clipped evaluation grid
      instance.addLayer({
        id: 'grid-fill',
        type: 'fill',
        source: 'grid',
        paint: {
          'fill-color': ['get', 'colour'],
          'fill-opacity': ['case', ['get', 'hasValue'], 0.82, 0.25],
        },
      })
      instance.addLayer({
        id: 'grid-line',
        type: 'line',
        source: 'grid',
        paint: {
          'line-color': '#000000',
          'line-width': 0.5,
          'line-opacity': 0.25,
        },
      })
      instance.addLayer({
        id: 'grid-extrapolated',
        type: 'line',
        source: 'grid',
        filter: ['==', ['get', 'extrapolated'], true],
        paint: {
          'line-color': '#ffffff',
          'line-width': 1,
          'line-opacity': 0.65,
          'line-dasharray': [2, 2],
        },
      })
      instance.addLayer({
        id: 'grid-selected',
        type: 'line',
        source: 'grid',
        filter: ['==', ['get', 'id'], '__none__'],
        paint: {
          'line-color': '#ffffff',
          'line-width': 2.5,
        },
      })

      // Custom parcel drawing layers
      instance.addLayer({
        id: 'draft-fill',
        type: 'fill',
        source: 'draft',
        filter: ['==', '$type', 'Polygon'],
        paint: { 'fill-color': '#4895ef', 'fill-opacity': 0.25 },
      })
      instance.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft',
        paint: { 'line-color': '#4895ef', 'line-width': 2.5, 'line-dasharray': [3, 2] },
      })
      instance.addLayer({
        id: 'draft-points',
        type: 'circle',
        source: 'draft',
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffffff',
          'circle-stroke-color': '#256abf',
          'circle-stroke-width': 2,
        },
      })

      ready.current = true
    })

    instance.on('click', (event: MapMouseEvent) => {
      if (stateRef.current.drawingMode) {
        stateRef.current.onAddDraftVertex([
          Number(event.lngLat.lng.toFixed(6)),
          Number(event.lngLat.lat.toFixed(6)),
        ])
        return
      }

      const gridHits = instance.queryRenderedFeatures(event.point, { layers: ['grid-fill'] })
      if (gridHits.length > 0) {
        const { row, col } = gridHits[0].properties as { row: number; col: number }
        stateRef.current.onSelectCell({ row, col } as Cell)
        return
      }

      const parcelHits = instance.queryRenderedFeatures(event.point, { layers: ['parcel-fill'] })
      if (parcelHits.length > 0) {
        const pid = String(parcelHits[0].properties?.parcel_id ?? '')
        const matched = stateRef.current.allParcels.find((p) => p.properties.parcel_id === pid)
        if (matched) stateRef.current.onSelectParcel(matched)
      }
    })

    for (const layer of ['parcel-fill', 'grid-fill']) {
      instance.on('mouseenter', layer, () => {
        if (!stateRef.current.drawingMode) instance.getCanvas().style.cursor = 'pointer'
      })
      instance.on('mouseleave', layer, () => {
        if (!stateRef.current.drawingMode) instance.getCanvas().style.cursor = ''
      })
    }

    map.current = instance
    return () => {
      instance.remove()
      map.current = null
      ready.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cursor feedback for custom parcel drawing
  useEffect(() => {
    const instance = map.current
    if (!instance) return
    instance.getCanvas().style.cursor = drawingMode ? 'crosshair' : ''
  }, [drawingMode])

  // Jump to region center / manual coordinate jump
  const lastViewKey = useRef(`${center[0]},${center[1]},${zoom}`)
  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const nextKey = `${center[0]},${center[1]},${zoom}`
    if (nextKey === lastViewKey.current) return
    lastViewKey.current = nextKey
    instance.jumpTo({ center, zoom })
  }, [center, zoom])

  // Swap orthophoto / street basemap
  useEffect(() => {
    const instance = map.current
    if (!instance || !ready.current) return
    const source = instance.getSource('basemap') as RasterTileSource | undefined
    source?.setTiles([basemap === 'ortho' ? ORTHOPHOTO : STREET])
  }, [basemap])

  // Update parcels GeoJSON
  const combinedParcelsGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: allParcels,
    }),
    [allParcels],
  )

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const apply = () => {
      const source = instance.getSource('parcels') as GeoJSONSource | undefined
      source?.setData(combinedParcelsGeoJson)
    }
    if (ready.current) apply()
    else instance.once('load', apply)
  }, [combinedParcelsGeoJson])

  useEffect(() => {
    const instance = map.current
    if (!instance || !ready.current) return
    instance.setFilter('parcel-selected', [
      '==',
      ['get', 'parcel_id'],
      selectedParcel?.properties.parcel_id ?? '__none__',
    ])
  }, [selectedParcel])

  // Update evaluation grid GeoJSON
  const gridGeoJson = useMemo(
    () =>
      buildGridGeoJson(
        grid,
        dateIndex,
        metric,
        colourMode,
        absoluteDomain,
        deviationExtent,
        fieldMeanOnDate,
      ),
    [grid, dateIndex, metric, colourMode, absoluteDomain, deviationExtent, fieldMeanOnDate],
  )

  useEffect(() => {
    const instance = map.current
    if (!instance) return
    const apply = () => {
      const source = instance.getSource('grid') as GeoJSONSource | undefined
      source?.setData(gridGeoJson)
      const cells = grid?.cells.length ?? 0
      if (instance.getLayer('grid-line')) {
        instance.setLayoutProperty(
          'grid-line',
          'visibility',
          cells > MAX_OUTLINED_CELLS ? 'none' : 'visible',
        )
      }
    }
    if (ready.current) apply()
    else instance.once('load', apply)
  }, [gridGeoJson, grid])

  useEffect(() => {
    const instance = map.current
    if (!instance || !ready.current) return
    instance.setFilter('grid-selected', [
      '==',
      ['get', 'id'],
      selectedCell ? `${selectedCell.row}-${selectedCell.col}` : '__none__',
    ])
  }, [selectedCell])

  // Update custom drawing draft geometry
  useEffect(() => {
    const instance = map.current
    if (!instance || !ready.current) return
    const features: GeoJSON.Feature[] = draftVertices.map((coord, idx) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: coord },
      properties: { idx },
    }))
    if (draftVertices.length >= 2) {
      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates:
            draftVertices.length >= 3 ? [...draftVertices, draftVertices[0]] : draftVertices,
        },
        properties: {},
      })
    }
    if (draftVertices.length >= 3) {
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [[...draftVertices, draftVertices[0]]],
        },
        properties: {},
      })
    }
    const source = instance.getSource('draft') as GeoJSONSource | undefined
    source?.setData({ type: 'FeatureCollection', features })
  }, [draftVertices])

  const fitTo = useCallback((bounds: [number, number, number, number]) => {
    map.current?.fitBounds(bounds as LngLatBoundsLike, {
      padding: { top: 44, bottom: 44, left: 60, right: 60 },
      duration: 500,
      maxZoom: 16.4,
    })
  }, [])

  useEffect(() => {
    if (grid) fitTo(grid.bounds)
  }, [grid, fitTo])

  return <div ref={container} style={{ position: 'absolute', inset: 0 }} />
}

function emptyCollection(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

function buildGridGeoJson(
  grid: Grid | null,
  dateIndex: number,
  metric: string,
  mode: ColourMode,
  domain: [number, number],
  extent: number,
  fieldMean: number | null,
): GeoJSON.FeatureCollection {
  if (!grid) return emptyCollection()

  const features: GeoJSON.Feature[] = grid.cells.map((cell) => {
    const value = cell.metrics[metric]?.[dateIndex] ?? null
    let colour = NO_DATA_FILL

    if (value !== null && Number.isFinite(value)) {
      if (mode === 'absolute') {
        colour = absoluteColour(value, domain)
      } else if (fieldMean !== null) {
        colour = deviationColour(value - fieldMean, extent)
      }
    }

    const [minLon, minLat, maxLon, maxLat] = cell.bounds
    const coordinates =
      cell.polygon.length > 0
        ? cell.polygon
        : [
            [
              [minLon, minLat],
              [maxLon, minLat],
              [maxLon, maxLat],
              [minLon, maxLat],
              [minLon, minLat],
            ],
          ]

    return {
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates },
      properties: {
        id: `${cell.row}-${cell.col}`,
        row: cell.row,
        col: cell.col,
        colour,
        hasValue: value !== null && Number.isFinite(value),
        extrapolated: cell.extrapolated,
        value,
      },
    }
  })

  return { type: 'FeatureCollection', features }
}
