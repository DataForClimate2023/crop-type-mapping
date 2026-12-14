/**
 * Client-side CSV and GeoJSON exports built directly from in-memory data.
 * Every file carries `#`-prefixed licence and provenance notices (readable with
 * `pandas.read_csv(path, comment="#")`).
 */

import type { Cell, Context, Forecast, Grid, Parcel } from './types'

function csvHeader(lines: string[]): string {
  return lines.map((line) => `# ${line}`).join('\n') + '\n'
}

function csvValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvRows(columns: string[], rows: unknown[][]): string {
  return [columns.join(','), ...rows.map((row) => row.map(csvValue).join(','))].join('\n') + '\n'
}

function saveFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function slug(parcel: Parcel | null, start: string, end: string): string {
  const id = parcel?.properties.parcel_id ?? 'sea_parcel'
  return `${id}_${start}_${end}`
}

function describe(parcel: Parcel | null, grid: Grid): string[] {
  const p = parcel?.properties
  const [minLon, minLat, maxLon, maxLat] = grid.bounds
  return [
    'SEA Crop Forecast Platform — parcel export (based on philkas97/remote-sensing-crop-forecast)',
    `parcel ${p?.parcel_id ?? '?'} · ${p?.crop_name ?? 'unknown'} (${p?.crop_code ?? '?'}) · ${p?.province ?? ''}, ${p?.country ?? ''}`,
    `bounds ${minLon.toFixed(6)},${minLat.toFixed(6)},${maxLon.toFixed(6)},${maxLat.toFixed(6)} (EPSG:4326)`,
    `cell_size ${grid.cell_size_m} m, edge_buffer ${grid.edge_buffer_m} m, ${grid.usable_scene_count}/${grid.scene_count} usable scenes`,
    ...grid.attributions,
  ]
}

export function downloadFieldMean(grid: Grid, parcel: Parcel | null, start: string, end: string) {
  const rows = grid.dates.map((date, i) => [
    date,
    grid.scenes[i]?.cloudCover ?? null,
    ...grid.metrics.map((m) => grid.field_mean[m]?.[i] ?? null),
  ])
  saveFile(
    `${slug(parcel, start, end)}_field_mean.csv`,
    csvHeader(describe(parcel, grid)) + csvRows(['date', 'scene_cloud_pct', ...grid.metrics], rows),
    'text/csv',
  )
}

export function downloadCells(grid: Grid, parcel: Parcel | null, start: string, end: string) {
  const rows: unknown[][] = []
  for (const cell of grid.cells) {
    const [minLon, minLat, maxLon, maxLat] = cell.bounds
    const lon = (minLon + maxLon) / 2
    const lat = (minLat + maxLat) / 2
    grid.dates.forEach((date, i) => {
      const values = grid.metrics.map((m) => cell.metrics[m]?.[i] ?? null)
      if (values.every((v) => v === null)) return
      rows.push([
        date,
        cell.row,
        cell.col,
        lat.toFixed(6),
        lon.toFixed(6),
        cell.coverage,
        cell.extrapolated ? 1 : 0,
        ...values,
      ])
    })
  }
  saveFile(
    `${slug(parcel, start, end)}_cells.csv`,
    csvHeader(describe(parcel, grid)) +
      csvRows(
        ['date', 'row', 'col', 'lat', 'lon', 'coverage', 'extrapolated', ...grid.metrics],
        rows,
      ),
    'text/csv',
  )
}

export function downloadCellsGeoJson(
  grid: Grid,
  parcel: Parcel | null,
  dateIndex: number,
  start: string,
  end: string,
) {
  const date = grid.dates[dateIndex] ?? ''
  const features = grid.cells.map((cell: Cell) => ({
    type: 'Feature' as const,
    geometry: { type: 'Polygon' as const, coordinates: cell.polygon },
    properties: {
      row: cell.row,
      col: cell.col,
      date,
      coverage: cell.coverage,
      extrapolated: cell.extrapolated,
      ...Object.fromEntries(grid.metrics.map((m) => [m, cell.metrics[m]?.[dateIndex] ?? null])),
    },
  }))
  const collection = {
    type: 'FeatureCollection',
    features,
    properties: {
      parcel_id: parcel?.properties.parcel_id ?? null,
      crop_name: parcel?.properties.crop_name ?? null,
      crop_code: parcel?.properties.crop_code ?? null,
      country: parcel?.properties.country ?? null,
      date,
      cell_size_m: grid.cell_size_m,
      attributions: grid.attributions,
    },
  }
  saveFile(
    `${slug(parcel, start, end)}_cells_${date}.geojson`,
    JSON.stringify(collection, null, 2),
    'application/geo+json',
  )
}

export function downloadForecast(
  forecast: Forecast,
  metric: string,
  parcel: Parcel | null,
  attributions: string[],
) {
  const rows = forecast.dates.map((date, i) => [
    date,
    forecast.lower[i],
    forecast.median[i],
    forecast.upper[i],
    forecast.anchored_median[i] ?? null,
    forecast.calendar_median?.[i] ?? null,
    forecast.baseline[i],
  ])
  const header = [
    `SEA Crop Forecast Platform — forecast of ${metric}`,
    `model ${forecast.model}` +
      (forecast.crop_label ? ` · calendar ${forecast.crop_label}` : '') +
      (forecast.memory_seasons !== null ? ` · memory_seasons ${forecast.memory_seasons}` : ''),
    `parcel ${parcel?.properties.parcel_id ?? '?'} · ${parcel?.properties.crop_name ?? '?'}`,
    forecast.note,
    ...attributions,
  ]
  saveFile(
    `${parcel?.properties.parcel_id ?? 'sea_parcel'}_${metric}_forecast.csv`,
    csvHeader(header) +
      csvRows(
        ['date', 'p10', 'p50', 'p90', 'anchored_calendar_p50', 'crop_calendar_p50', 'persistence'],
        rows,
      ),
    'text/csv',
  )
}

export function downloadWeather(context: Context, parcel: Parcel | null) {
  const series = context.weather[0]
  if (!series) return
  const varNames = Object.keys(series.variables)
  const columns = [
    'date',
    ...varNames.map((v) => `${v}${series.units[v] ? ` [${series.units[v]}]` : ''}`),
    'gdd_daily [°C·d]',
    'gdd_cumulative [°C·d]',
    'water_balance_cumulative [mm]',
  ]
  const rows = series.dates.map((date, i) => [
    date,
    ...varNames.map((v) => series.variables[v]?.[i] ?? null),
    context.derived.gdd_daily?.[i] ?? null,
    context.derived.gdd_cumulative?.[i] ?? null,
    context.derived.water_balance_cumulative?.[i] ?? null,
  ])
  saveFile(
    `${parcel?.properties.parcel_id ?? 'sea_parcel'}_weather.csv`,
    csvHeader([
      `SEA Crop Forecast Platform — daily weather at ${context.lat.toFixed(5)}, ${context.lon.toFixed(5)}`,
      ...context.attributions,
    ]) + csvRows(columns, rows),
    'text/csv',
  )
}
