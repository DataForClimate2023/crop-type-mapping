/**
 * SEA Crop Forecast Platform — Parcel-level remote sensing crop growth forecasting
 * for Southeast Asia, modeled on philkas97/remote-sensing-crop-forecast.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CellTable } from './components/CellTable'
import { ContextPanel } from './components/ContextPanel'
import { FieldMap } from './components/FieldMap'
import { ForecastMetricsBar } from './components/ForecastMetricsBar'
import { Legend } from './components/Legend'
import { TimeSeriesChart } from './components/TimeSeriesChart'
import { Timeline } from './components/Timeline'
import {
  fetchContext,
  fetchForecast,
  fetchGrid,
  fetchHistory,
  fetchParcels,
} from './lib/api'
import {
  downloadCells,
  downloadCellsGeoJson,
  downloadFieldMean,
  downloadForecast,
  downloadWeather,
} from './lib/download'
import {
  METRICS,
  absoluteDomain as computeDomain,
  defaultDateIndex,
  deviationExtent as computeExtent,
  metricInfo,
} from './lib/scales'
import { SEA_CROP_CALENDARS, calendarForCode, formatIsoDate } from './lib/seaCrops'
import {
  REGION_HUBS,
  createCustomParcel,
  getRegionHub,
} from './lib/seaParcels'
import type {
  BasemapMode,
  Cell,
  ColourMode,
  Context,
  FieldHistory,
  Forecast,
  Grid,
  Parcel,
  ParcelCollection,
} from './lib/types'

const YEARS = [2025, 2024, 2023, 2022, 2021, 2020]
const REQUESTED_METRICS = METRICS.map((m) => m.key)

const CELL_SIZES = [
  { value: 10, label: '10 m (native)' },
  { value: 20, label: '20 m' },
  { value: 30, label: '30 m' },
  { value: 50, label: '50 m' },
] as const

const EDGE_BUFFERS = [
  { value: 10, label: '10 m (1 px)' },
  { value: 20, label: '20 m' },
  { value: 0, label: 'none' },
] as const

const HORIZONS = [
  { value: 0, label: 'To end of season' },
  { value: 3, label: '15 days' },
  { value: 6, label: '30 days' },
  { value: 12, label: '60 days' },
  { value: 18, label: '90 days' },
] as const

const CHART_HEIGHTS = [
  { value: 0, label: 'Hidden' },
  { value: 185, label: 'Compact' },
  { value: 240, label: 'Medium' },
  { value: 340, label: 'Large' },
] as const

type PanelTab = 'field' | 'context'

export default function App() {
  const [regionId, setRegionId] = useState<string>(REGION_HUBS[0].id)
  const [year, setYear] = useState<number>(2024)
  const [metric, setMetric] = useState<string>('lai')
  const [colourMode, setColourMode] = useState<ColourMode>('deviation')
  const [basemap, setBasemap] = useState<BasemapMode>('ortho')
  const [cellSize, setCellSize] = useState<number>(20)
  const [edgeBuffer, setEdgeBuffer] = useState<number>(10)
  const [tab, setTab] = useState<PanelTab>('field')
  const [showTable, setShowTable] = useState(false)
  const [useWeather, setUseWeather] = useState(true)
  const [horizon, setHorizon] = useState<number>(0)
  const [chartHeight, setChartHeight] = useState<number>(185)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [range, setRange] = useState<{ start: string; end: string } | null>(null)

  const [parcels, setParcels] = useState<ParcelCollection | null>(null)
  const [customParcels, setCustomParcels] = useState<Parcel[]>([])
  const [selectedParcel, setSelectedParcel] = useState<Parcel | null>(null)
  const [grid, setGrid] = useState<Grid | null>(null)
  const [dateIndex, setDateIndex] = useState<number>(0)
  const [selectedCell, setSelectedCell] = useState<Cell | null>(null)
  const [forecast, setForecast] = useState<Forecast | null>(null)
  const [context, setContext] = useState<Context | null>(null)
  const [history, setHistory] = useState<FieldHistory | null>(null)

  const [loadingGrid, setLoadingGrid] = useState(false)
  const [loadingContext, setLoadingContext] = useState(false)
  const [loadingForecast, setLoadingForecast] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Custom parcel drawing state
  const [drawingMode, setDrawingMode] = useState(false)
  const [draftVertices, setDraftVertices] = useState<[number, number][]>([])
  const [draftCropCode, setDraftCropCode] = useState<string>('SEA-RICE-WS')

  // Coordinate jump state
  const [coordInput, setCoordInput] = useState('')
  const [mapView, setMapView] = useState<{ center: [number, number]; zoom: number }>(() => {
    const hub = getRegionHub(REGION_HUBS[0].id)
    return { center: hub.center, zoom: hub.zoom }
  })

  const gridRequest = useRef<AbortController | null>(null)
  const contextRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const hub = useMemo(() => getRegionHub(regionId), [regionId])

  // Season window adapts to the selected parcel's crop calendar unless user overrides dates
  const season = useMemo(() => {
    if (range) return range
    const cal = calendarForCode(selectedParcel?.properties.crop_code)
    if (cal) {
      const [sm, sd, em, ed] = cal.defaultWindow
      return {
        start: formatIsoDate(year, sm, sd),
        end: formatIsoDate(year, em, ed),
      }
    }
    return {
      start: `${year}-${hub.defaultSeasonRange.start.slice(5)}`,
      end: `${year}-${hub.defaultSeasonRange.end.slice(5)}`,
    }
  }, [range, selectedParcel, year, hub])

  const contextSteps = useMemo(() => {
    const days = (Date.parse(season.end) - Date.parse(season.start)) / 86_400_000
    return Math.max(0, Math.round(days / 5))
  }, [season])

  // Load region parcels and auto-select the first parcel on region or year switch
  useEffect(() => {
    let active = true
    const nextHub = getRegionHub(regionId)
    setMapView({ center: nextHub.center, zoom: nextHub.zoom })
    setRange(null)
    setSelectedCell(null)
    setForecast(null)
    setContext(null)

    fetchParcels(regionId, year).then((collection) => {
      if (!active) return
      setParcels(collection)
      if (collection.features.length > 0) {
        setSelectedParcel(collection.features[0])
      } else {
        setSelectedParcel(null)
      }
    })
    return () => {
      active = false
    }
  }, [regionId, year])

  // Evaluate grid whenever parcel, date range, resolution, or edge buffer changes
  useEffect(() => {
    if (!selectedParcel) {
      setGrid(null)
      return
    }
    gridRequest.current?.abort()
    const controller = new AbortController()
    gridRequest.current = controller

    setLoadingGrid(true)
    setError(null)
    setSelectedCell(null)
    setForecast(null)

    fetchGrid(
      selectedParcel,
      season.start,
      season.end,
      REQUESTED_METRICS,
      cellSize,
      edgeBuffer,
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return
        setGrid(result)
        const observedAt = (idx: number) => {
          if (result.cells.length === 0) return 0
          const seen = result.cells.filter(
            (c) => (c.metrics[metric]?.[idx] ?? null) !== null,
          ).length
          return seen / result.cells.length
        }
        setDateIndex(defaultDateIndex(result.field_mean[metric] ?? [], observedAt))
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingGrid(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedParcel, season.start, season.end, cellSize, edgeBuffer])

  // Fetch multi-season field history & live Open-Meteo / SoilGrids site context for the selected parcel
  useEffect(() => {
    if (!selectedParcel) {
      setHistory(null)
      setContext(null)
      return
    }

    let cancelled = false
    fetchHistory(selectedParcel, year, metric).then((h) => {
      if (!cancelled) setHistory(h)
    })

    contextRequest.current?.abort()
    const controller = new AbortController()
    contextRequest.current = controller
    setLoadingContext(true)

    fetchContext(selectedParcel, season.start, season.end, year, controller.signal)
      .then((ctx) => {
        if (!controller.signal.aborted) setContext(ctx)
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingContext(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedParcel, season.start, season.end, year, metric])

  const runForecastNow = useCallback(() => {
    if (!grid || !selectedParcel) return
    const series = selectedCell
      ? (selectedCell.metrics[metric] ?? [])
      : (grid.field_mean[metric] ?? [])

    setLoadingForecast(true)
    fetchForecast(
      grid.dates,
      series,
      metric,
      selectedParcel.properties.crop_code,
      horizon,
      useWeather,
      history,
      context,
    )
      .then(setForecast)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoadingForecast(false))
  }, [grid, selectedParcel, selectedCell, metric, horizon, useWeather, history, context])

  // Auto-run forecast whenever the parcel grid, metric, selection, horizon, or site context updates
  useEffect(() => {
    if (grid && grid.dates.length > 0 && selectedParcel) {
      runForecastNow()
    }
  }, [grid, selectedParcel, selectedCell, metric, horizon, useWeather, history, context, runForecastNow])

  const onSelectParcel = useCallback((parcel: Parcel) => {
    setRange(null)
    setSelectedParcel(parcel)
  }, [])

  const onSelectCell = useCallback(
    (cell: Cell | null) => {
      if (!cell || !grid) {
        setSelectedCell(null)
        return
      }
      const full = grid.cells.find((c) => c.row === cell.row && c.col === cell.col) ?? null
      setSelectedCell((curr) =>
        curr && full && curr.row === full.row && curr.col === full.col ? null : full,
      )
    },
    [grid],
  )

  const handleFinishCustomParcel = () => {
    if (draftVertices.length < 3) return
    const created = createCustomParcel(draftVertices, draftCropCode, regionId)
    setCustomParcels((prev) => [...prev, created])
    setRange(null)
    setSelectedParcel(created)
    setDraftVertices([])
    setDrawingMode(false)
  }

  const handleJumpCoords = (e: React.FormEvent) => {
    e.preventDefault()
    const parts = coordInput.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n))
    if (parts.length >= 2) {
      const [lat, lon] = parts
      if (lat >= -15 && lat <= 28 && lon >= 90 && lon <= 145) {
        setMapView({ center: [lon, lat], zoom: 14.5 })
        setCoordInput('')
      } else {
        setError('Coordinates should be within Southeast Asia (lat −15..28, lon 90..145).')
      }
    }
  }

  const allSeries = useMemo(
    () => (grid ? grid.cells.map((c) => c.metrics[metric] ?? []) : []),
    [grid, metric],
  )
  const absoluteDomain = useMemo(
    () => computeDomain(allSeries, metricInfo(metric).fallbackDomain),
    [allSeries, metric],
  )
  const fieldMeanOnDate = grid?.field_mean[metric]?.[dateIndex] ?? null
  const deviationExtent = useMemo(() => {
    if (!grid || fieldMeanOnDate === null) return 1
    const deviations: number[] = []
    for (const cell of grid.cells) {
      const val = cell.metrics[metric]?.[dateIndex]
      if (val !== null && val !== undefined) deviations.push(val - fieldMeanOnDate)
    }
    return computeExtent(deviations)
  }, [grid, metric, dateIndex, fieldMeanOnDate])

  const coverageAt = useCallback(
    (idx: number) => {
      if (!grid || grid.cells.length === 0) return 0
      const observed = grid.cells.filter(
        (c) => (c.metrics[metric]?.[idx] ?? null) !== null,
      ).length
      return observed / grid.cells.length
    },
    [grid, metric],
  )

  const allVisibleParcels = useMemo(
    () => [...(parcels?.features ?? []), ...customParcels],
    [parcels, customParcels],
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Top control bar */}
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginRight: 4 }}>
          <strong style={{ fontSize: 13.5, letterSpacing: '-0.01em' }}>
            SEA Crop Forecast
          </strong>
        </div>

        <Field label="Basin">
          <select value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            {REGION_HUBS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}, {r.country}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Season">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Metric">
          <select value={metric} onChange={(e) => setMetric(e.target.value)}>
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Colour">
          <select
            value={colourMode}
            onChange={(e) => setColourMode(e.target.value as ColourMode)}
          >
            <option value="deviation">Deviation from mean</option>
            <option value="absolute">Absolute value</option>
          </select>
        </Field>

        <Field label="From">
          <input
            type="date"
            value={season.start}
            max={season.end}
            onChange={(e) => setRange({ start: e.target.value, end: season.end })}
          />
        </Field>

        <Field label="To">
          <input
            type="date"
            value={season.end}
            min={season.start}
            onChange={(e) => setRange({ start: season.start, end: e.target.value })}
          />
        </Field>

        <Field label="Buffer">
          <select
            value={edgeBuffer}
            onChange={(e) => setEdgeBuffer(Number(e.target.value))}
          >
            {EDGE_BUFFERS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Grid">
          <select value={cellSize} onChange={(e) => setCellSize(Number(e.target.value))}>
            {CELL_SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Map">
          <select
            value={basemap}
            onChange={(e) => setBasemap(e.target.value as BasemapMode)}
          >
            <option value="ortho">Orthophoto</option>
            <option value="street">Street map</option>
          </select>
        </Field>

        <button
          type="button"
          className={drawingMode ? 'btn-active' : undefined}
          onClick={() => {
            setDrawingMode((v) => !v)
            setDraftVertices([])
          }}
        >
          {drawingMode ? 'Cancel draw' : '+ Draw parcel'}
        </button>

        <button
          type="button"
          style={{ marginLeft: 'auto' }}
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          title="Toggle light/dark cartography theme"
        >
          {theme === 'light' ? 'Dark' : 'Light'}
        </button>
      </header>

      {/* Main map + sidebar split */}
      <div className="workspace">
        <main className="map-pane">
          <FieldMap
            center={mapView.center}
            zoom={mapView.zoom}
            parcels={parcels}
            customParcels={customParcels}
            selectedParcel={selectedParcel}
            grid={grid}
            dateIndex={dateIndex}
            metric={metric}
            colourMode={colourMode}
            absoluteDomain={absoluteDomain}
            deviationExtent={deviationExtent}
            fieldMeanOnDate={fieldMeanOnDate}
            selectedCell={selectedCell}
            basemap={basemap}
            drawingMode={drawingMode}
            draftVertices={draftVertices}
            onAddDraftVertex={(pt) => setDraftVertices((prev) => [...prev, pt])}
            onSelectParcel={onSelectParcel}
            onSelectCell={onSelectCell}
          />

          {/* Drawing mode floating toolbar */}
          {drawingMode && (
            <div className="map-overlay" style={overlayStyle}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                Draw a custom Southeast Asia parcel
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Click on the orthophoto to place corners ({draftVertices.length} placed, min 3).
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  value={draftCropCode}
                  onChange={(e) => setDraftCropCode(e.target.value)}
                >
                  {Object.values(SEA_CROP_CALENDARS).map((cal) => (
                    <option key={cal.code} value={cal.code}>
                      {cal.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={draftVertices.length < 3}
                  onClick={handleFinishCustomParcel}
                >
                  Evaluate parcel
                </button>
                <button
                  type="button"
                  disabled={draftVertices.length === 0}
                  onClick={() => setDraftVertices((v) => v.slice(0, -1))}
                >
                  Undo
                </button>
              </div>
            </div>
          )}

          {loadingGrid && !drawingMode && (
            <div style={overlayStyle}>
              Querying Sentinel-2 L2A overpasses & building clipped grid…
            </div>
          )}
        </main>

        {/* Right inspection sidebar */}
        <aside className="sidebar">
          {error && (
            <p
              role="alert"
              style={{
                margin: 0,
                padding: '7px 10px',
                borderRadius: 5,
                background: 'var(--surface-sunken)',
                borderLeft: '3px solid var(--status-critical)',
                fontSize: 12,
              }}
            >
              {error}{' '}
              <button
                type="button"
                style={{ marginLeft: 8, padding: '1px 6px', fontSize: 11 }}
                onClick={() => setError(null)}
              >
                Dismiss
              </button>
            </p>
          )}

          {/* Parcel quick switcher + coordinate jump */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label="Select parcel in basin"
              style={{ flex: 1, minWidth: 160 }}
              value={selectedParcel?.properties.parcel_id ?? ''}
              onChange={(e) => {
                const found = allVisibleParcels.find(
                  (p) => p.properties.parcel_id === e.target.value,
                )
                if (found) onSelectParcel(found)
              }}
            >
              {allVisibleParcels.map((p) => (
                <option key={p.properties.parcel_id} value={p.properties.parcel_id}>
                  {p.properties.parcel_id} · {p.properties.crop_name} ({p.properties.area_ha} ha)
                </option>
              ))}
            </select>

            <form onSubmit={handleJumpCoords} style={{ display: 'flex', gap: 4 }}>
              <input
                type="text"
                value={coordInput}
                onChange={(e) => setCoordInput(e.target.value)}
                placeholder="lat, lon"
                aria-label="Jump to latitude, longitude"
                style={{ width: 96 }}
              />
              <button type="submit" style={{ padding: '3px 8px', fontSize: 11.5 }}>
                Go
              </button>
            </form>
          </div>

          {selectedParcel && <ParcelSummary parcel={selectedParcel} grid={grid} />}

          {/* Tabs */}
          {grid && (
            <div
              role="tablist"
              aria-label="Parcel panel tabs"
              style={{
                display: 'flex',
                gap: 4,
                borderBottom: '1px solid var(--border)',
              }}
            >
              {(
                [
                  ['field', 'Field & grid'],
                  ['context', 'Weather, soil & scenes'],
                ] as [PanelTab, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  style={{
                    border: 'none',
                    borderRadius: 0,
                    background: 'none',
                    padding: '6px 10px',
                    fontWeight: tab === key ? 600 : 400,
                    borderBottom:
                      tab === key ? '2px solid var(--series-1)' : '2px solid transparent',
                    color: tab === key ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {tab === 'context' && grid && (
            <>
              {loadingContext && !context && (
                <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                  Fetching live Open-Meteo ERA5 weather & ISRIC SoilGrids v2.0…
                </p>
              )}
              {context && (
                <>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => downloadWeather(context, selectedParcel)}
                    >
                      Download weather (CSV)
                    </button>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {context.lat.toFixed(4)}°N, {context.lon.toFixed(4)}°E
                    </span>
                  </div>
                  <ContextPanel
                    context={context}
                    markerDate={grid.dates[dateIndex] ?? null}
                    scenes={grid.scenes}
                  />
                </>
              )}
            </>
          )}

          {tab === 'field' && grid && grid.dates.length > 0 && (
            <>
              <Timeline
                dates={grid.dates}
                scenes={grid.scenes}
                index={dateIndex}
                coverage={coverageAt}
                onChange={setDateIndex}
              />

              <Legend
                mode={colourMode}
                metric={metric}
                domain={absoluteDomain}
                extent={deviationExtent}
              />

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setShowTable((v) => !v)}>
                  {showTable ? 'Hide cell table' : 'Show cell table'}
                </button>
                {selectedCell && (
                  <button type="button" onClick={() => setSelectedCell(null)}>
                    Clear cell {selectedCell.row}·{selectedCell.col}
                  </button>
                )}
              </div>

              {showTable && (
                <CellTable
                  grid={grid}
                  metric={metric}
                  dateIndex={dateIndex}
                  selectedCell={selectedCell}
                  onSelectCell={(c) => onSelectCell(c)}
                />
              )}

              <DownloadPanel
                onFieldMean={() =>
                  downloadFieldMean(grid, selectedParcel, season.start, season.end)
                }
                onCells={() => downloadCells(grid, selectedParcel, season.start, season.end)}
                onGeoJson={() =>
                  downloadCellsGeoJson(
                    grid,
                    selectedParcel,
                    dateIndex,
                    season.start,
                    season.end,
                  )
                }
                date={grid.dates[dateIndex] ?? ''}
              />

              <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-muted)' }}>
                {grid.usable_scene_count} of {grid.scene_count} Sentinel-2 scenes usable ·{' '}
                {grid.cells.length} clipped cells ({grid.cell_size_m} m)
                {grid.edge_buffer_m > 0 && (
                  <>
                    {' '}
                    · {grid.edge_buffer_m} m bund buffer ({grid.extrapolated_cells} rim cells
                    extrapolated)
                  </>
                )}
              </p>
            </>
          )}

          <footer
            style={{
              marginTop: 'auto',
              paddingTop: 10,
              borderTop: '1px solid var(--border)',
              fontSize: 10.5,
              color: 'var(--text-muted)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
            }}
          >
            <div>
              Architecture based on{' '}
              <a
                href="https://github.com/philkas97/remote-sensing-crop-forecast"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'inherit' }}
              >
                philkas97/remote-sensing-crop-forecast
              </a>
            </div>
            {(grid?.attributions ?? parcels?.attributions ?? []).map((line) => (
              <div key={line}>{line}</div>
            ))}
          </footer>
        </aside>
      </div>

      {/* Full-width bottom growth curve & season forecast section */}
      {grid && grid.dates.length > 0 && chartHeight > 0 && (
        <section
          style={{
            borderTop: '1px solid var(--border)',
            background: 'var(--surface-1)',
            padding: '8px 16px 10px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'center',
              flexWrap: 'wrap',
              marginBottom: 4,
            }}
          >
            <strong style={{ fontSize: 13 }}>
              {metricInfo(metric).label} growth curve & forecast
              {selectedCell
                ? ` · cell ${selectedCell.row}·${selectedCell.col}`
                : ' · parcel mean'}
            </strong>

            <button
              type="button"
              className="btn-primary"
              onClick={runForecastNow}
              disabled={loadingForecast}
            >
              {loadingForecast ? 'Forecasting…' : 'Forecast'}
            </button>

            <Field label="Horizon">
              <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
                {HORIZONS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </Field>

            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
              <input
                type="checkbox"
                checked={useWeather}
                onChange={(e) => setUseWeather(e.target.checked)}
              />
              Weather & soil correction
            </label>

            <span
              style={{
                marginLeft: 'auto',
                fontSize: 11.5,
                color: 'var(--text-muted)',
              }}
            >
              context: {grid.dates.length} scenes over {contextSteps} five-day steps
              {history ? ` · ${history.seasons} earlier seasons compared` : ''}
            </span>

            <Field label="Chart">
              <select
                value={chartHeight}
                onChange={(e) => setChartHeight(Number(e.target.value))}
              >
                {CHART_HEIGHTS.map((h) => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <TimeSeriesChart
            grid={grid}
            metric={metric}
            selectedCell={selectedCell}
            forecast={forecast}
            dateIndex={dateIndex}
            onPickDate={setDateIndex}
            height={chartHeight}
          />

          {forecast?.skill && (
            <ForecastMetricsBar
              skill={forecast.skill}
              metricLabel={metricInfo(metric).label}
            />
          )}

          {forecast && (
            <div
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                marginTop: 6,
                fontSize: 11.5,
                color: 'var(--text-secondary)',
              }}
            >
              <span>
                <strong>
                  {forecast.model === 'crop_season'
                    ? 'Season forecaster (anchored crop calendar + learned residual correction)'
                    : 'Double-logistic phenology fallback'}
                </strong>
                {forecast.crop_label ? ` · ${forecast.crop_label}` : ''}. {forecast.note}
              </span>
              <button
                type="button"
                style={{ marginLeft: 'auto', flexShrink: 0 }}
                onClick={() =>
                  downloadForecast(forecast, metric, selectedParcel, grid.attributions)
                }
              >
                Download forecast (CSV)
              </button>
            </div>
          )}
        </section>
      )}

      {grid && grid.dates.length > 0 && chartHeight === 0 && (
        <button
          type="button"
          onClick={() => setChartHeight(185)}
          style={{
            borderTop: '1px solid var(--border)',
            borderLeft: 'none',
            borderRight: 'none',
            borderBottom: 'none',
            borderRadius: 0,
            background: 'var(--surface-1)',
            padding: '6px 16px',
            textAlign: 'left',
          }}
        >
          Show {metricInfo(metric).label} growth curve & forecast
        </button>
      )}
    </div>
  )
}

const overlayStyle: React.CSSProperties = {
  position: 'absolute',
  left: '50%',
  top: 14,
  transform: 'translateX(-50%)',
  padding: '10px 14px',
  borderRadius: 6,
  background: 'var(--surface-1)',
  border: '1px solid var(--border)',
  boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
  textAlign: 'center',
  maxWidth: 440,
  zIndex: 5,
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
      <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
      {children}
    </label>
  )
}

function ParcelSummary({ parcel, grid }: { parcel: Parcel; grid: Grid | null }) {
  const p = parcel.properties
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>{p.crop_name}</h2>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>({p.local_crop_name})</span>
      </div>

      <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
        {p.parcel_id} · {p.province}, {p.country} · {p.area_ha.toFixed(2)} ha ·{' '}
        {p.irrigated ? 'Irrigated' : 'Rainfed'} · {p.season_cycle}
      </p>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
        {grid && (
          <span className={`badge ${grid.stac_source === 'live' ? 'badge-live' : 'badge-sample'}`}>
            <span className="badge-dot" />
            {grid.stac_source === 'live'
              ? 'Live Sentinel-2 STAC catalog'
              : '5-day Sentinel-2 schedule'}
          </span>
        )}
        <span className="badge badge-sample">
          <span className="badge-dot" />
          Sample parcel reflectance grid
        </span>
      </div>

      {!p.single_growth_curve && (
        <p
          style={{
            margin: '4px 0 0',
            padding: '6px 9px',
            fontSize: 11.5,
            borderRadius: 4,
            background: 'var(--surface-sunken)',
            borderLeft: '3px solid var(--status-warning)',
          }}
        >
          <strong>Perennial / multi-harvest crop.</strong> Canopy stays evergreen or follows a
          wintering/frond cycle rather than a single sowing-to-harvest arc, so growth-curve
          forecasts have wider uncertainty.
        </p>
      )}
    </div>
  )
}

function DownloadPanel({
  onFieldMean,
  onCells,
  onGeoJson,
  date,
}: {
  onFieldMean: () => void
  onCells: () => void
  onGeoJson: () => void
  date: string
}) {
  return (
    <section
      aria-label="Download parcel data"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '9px 11px',
        borderRadius: 6,
        background: 'var(--surface-sunken)',
      }}
    >
      <strong style={{ fontSize: 12.5 }}>Export parcel data</strong>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" onClick={onFieldMean}>
          Parcel mean (CSV)
        </button>
        <button type="button" onClick={onCells}>
          All cells (CSV)
        </button>
        <button type="button" onClick={onGeoJson}>
          Cells {date} (GeoJSON)
        </button>
      </div>
      <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
        Built in browser with `#` CC BY / Copernicus licence notices. GeoJSON loads directly in QGIS.
      </span>
    </section>
  )
}
