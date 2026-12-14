/**
 * Precision SVG growth curve & season forecast chart.
 *
 * Renders:
 * - Every cell faintly behind the mean (showing within-field spatial spread)
 * - Field mean (solid blue) and optional selected cell (solid orange)
 * - Season forecast median (dashed blue) + calibrated 10–90% prediction fan
 * - Crop calendar usual curve (dotted grey reference)
 * - Post-origin observed ground-truth crosses (×) when running in hindcast mode
 * - Interactive crosshair snapped to dates; click any observed date to scrub the map
 */

import { useEffect, useMemo, useRef, useState } from 'react'

import { metricInfo } from '../lib/scales'
import type { Cell, Forecast, Grid } from '../lib/types'

const PADDING = { top: 14, right: 98, bottom: 32, left: 50 }
const MAX_SPAGHETTI_LINES = 250

interface Props {
  grid: Grid
  metric: string
  selectedCell: Cell | null
  forecast: Forecast | null
  dateIndex: number
  onPickDate: (index: number) => void
  height?: number
}

export function TimeSeriesChart({
  grid,
  metric,
  selectedCell,
  forecast,
  dateIndex,
  onPickDate,
  height = 280,
}: Props) {
  const wrapRef = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(820)
  const [hover, setHover] = useState<number | null>(null)
  const info = metricInfo(metric)

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const update = () => {
      if (node.clientWidth > 100) setWidth(node.clientWidth)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(node)
    return () => ro.disconnect()
  }, [])

  const model = useMemo(
    () => buildModel(grid, metric, selectedCell, forecast, width, height),
    [grid, metric, selectedCell, forecast, width, height],
  )

  if (!model) {
    return (
      <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
        No usable observations for {info.label} in this period.
      </p>
    )
  }

  const { x, y, dates, cellPaths, meanPath, cellPath, band, medianPath, calendarPath, yTicks, xTicks } =
    model
  const active = hover ?? (dateIndex < model.base ? dateIndex : -1)

  return (
    <figure ref={wrapRef} style={{ margin: 0 }}>
      <svg
        width="100%"
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${info.label} growth curve and forecast for selected parcel`}
        style={{ display: 'block', touchAction: 'none', cursor: 'crosshair' }}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          const px = ((event.clientX - rect.left) / rect.width) * width
          setHover(nearestIndex(dates.length, x, px))
        }}
        onClick={() => hover !== null && hover < model.base && onPickDate(hover)}
      >
        {/* Recessive horizontal gridlines */}
        {yTicks.map((tick) => (
          <g key={`y-${tick}`}>
            <line
              x1={PADDING.left}
              x2={width - PADDING.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--gridline)"
              strokeWidth={1}
            />
            <text
              x={PADDING.left - 8}
              y={y(tick) + 4}
              textAnchor="end"
              fontSize={11}
              fill="var(--text-muted)"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}

        {xTicks.map(({ index, label }) => (
          <text
            key={`x-${index}`}
            x={x(index)}
            y={height - PADDING.bottom + 18}
            textAnchor="middle"
            fontSize={11}
            fill="var(--text-muted)"
          >
            {label}
          </text>
        ))}

        {/* Vertical dashed forecast origin divider */}
        {forecast && model.base > 0 && (
          <line
            x1={x(model.base - 1)}
            x2={x(model.base - 1)}
            y1={PADDING.top}
            y2={height - PADDING.bottom}
            stroke="var(--axis)"
            strokeWidth={1.2}
            strokeDasharray="3 3"
          />
        )}

        {/* Faint per-cell curves showing within-field dispersion */}
        {cellPaths.map((path, i) => (
          <path
            key={i}
            d={path}
            fill="none"
            stroke="var(--text-muted)"
            strokeWidth={1}
            strokeOpacity={0.16}
          />
        ))}

        {/* 10–90% calibrated uncertainty fan */}
        {band && <path d={band} fill="var(--series-1)" fillOpacity={0.17} stroke="none" />}

        {/* Crop calendar usual curve */}
        {calendarPath && (
          <path
            d={calendarPath}
            fill="none"
            stroke="var(--text-muted)"
            strokeWidth={1.6}
            strokeDasharray="2 4"
            strokeLinecap="round"
          />
        )}

        {/* Forecast median */}
        {medianPath && (
          <path
            d={medianPath}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth={2.2}
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
        )}

        {/* Post-hindcast observed ground-truth crosses */}
        {model.after.map(({ cx, cy }, i) => (
          <path
            key={`after-${i}`}
            d={`M${cx - 3.6},${cy - 3.6}L${cx + 3.6},${cy + 3.6}M${cx - 3.6},${cy + 3.6}L${cx + 3.6},${cy - 3.6}`}
            stroke="var(--text-primary)"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        ))}

        {/* Observed field mean */}
        <path
          d={meanPath}
          fill="none"
          stroke="var(--series-1)"
          strokeWidth={2.2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Selected cell curve */}
        {cellPath && (
          <path
            d={cellPath}
            fill="none"
            stroke="var(--series-2)"
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Interactive vertical crosshair */}
        {active >= 0 && active < dates.length && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={PADDING.top}
            y2={height - PADDING.bottom}
            stroke="var(--text-secondary)"
            strokeWidth={1}
            strokeOpacity={0.5}
          />
        )}

        {active >= 0 &&
          model.markers(active).map((marker) => (
            <circle
              key={marker.key}
              cx={marker.cx}
              cy={marker.cy}
              r={4.2}
              fill={marker.colour}
              stroke="var(--surface-1)"
              strokeWidth={2}
            />
          ))}

        <line
          x1={PADDING.left}
          x2={width - PADDING.right}
          y1={height - PADDING.bottom}
          y2={height - PADDING.bottom}
          stroke="var(--axis)"
          strokeWidth={1}
        />

        {/* Direct right-hand line-end labels */}
        {labelPositions(model.meanEndY, model.cellEndY, cellPath !== null).map((label) => (
          <text
            key={label.key}
            x={width - PADDING.right + 8}
            y={label.y + 4}
            fontSize={11}
            fill={label.key === 'mean' ? 'var(--series-1)' : 'var(--series-2)'}
            fontWeight={500}
          >
            {label.key === 'mean'
              ? 'Field mean'
              : `Cell ${selectedCell?.row}·${selectedCell?.col}`}
          </text>
        ))}
      </svg>

      <figcaption
        style={{
          display: 'flex',
          gap: 14,
          flexWrap: 'wrap',
          alignItems: 'center',
          marginTop: 6,
          fontSize: 11.5,
          color: 'var(--text-secondary)',
        }}
      >
        <LegendKey colour="var(--series-1)" label={`${info.label} field mean`} />
        {selectedCell && (
          <LegendKey
            colour="var(--series-2)"
            label={`Cell ${selectedCell.row}·${selectedCell.col}`}
          />
        )}
        {forecast && <LegendKey colour="var(--series-1)" label="Season forecast (p50 & 10–90%)" dashed />}
        {calendarPath && (
          <LegendKey
            colour="var(--text-muted)"
            label={`Usual ${forecast?.crop_label ?? 'crop'} calendar`}
            dashed
          />
        )}
        {model.after.length > 0 && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <svg width={10} height={10} aria-hidden="true">
              <path
                d="M1.5,1.5L8.5,8.5M1.5,8.5L8.5,1.5"
                stroke="var(--text-primary)"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
            </svg>
            Observed after {forecast?.hindcast_from}
          </span>
        )}
        <LegendKey
          colour="var(--text-muted)"
          label={
            model.sampledFraction < 1
              ? `${cellPaths.length} of ${model.cellCount} cells`
              : 'Individual cells'
          }
          faint
        />
        <span
          style={{
            marginLeft: 'auto',
            fontVariantNumeric: 'tabular-nums',
            color: 'var(--text-primary)',
            fontWeight: 500,
          }}
        >
          {readout(model, active, info.unit)}
        </span>
      </figcaption>
    </figure>
  )
}

function labelPositions(
  meanY: number,
  cellY: number | null,
  hasCell: boolean,
): { key: 'mean' | 'cell'; y: number }[] {
  if (!hasCell || cellY === null) return [{ key: 'mean', y: meanY }]
  const minGap = 14
  if (Math.abs(meanY - cellY) >= minGap) {
    return [
      { key: 'mean', y: meanY },
      { key: 'cell', y: cellY },
    ]
  }
  const mid = (meanY + cellY) / 2
  const meanFirst = meanY <= cellY
  return [
    { key: 'mean', y: mid + (meanFirst ? -minGap / 2 : minGap / 2) },
    { key: 'cell', y: mid + (meanFirst ? minGap / 2 : -minGap / 2) },
  ]
}

function LegendKey({
  colour,
  label,
  dashed,
  faint,
}: {
  colour: string
  label: string
  dashed?: boolean
  faint?: boolean
}) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <svg width={18} height={8} aria-hidden="true">
        <line
          x1={0}
          x2={18}
          y1={4}
          y2={4}
          stroke={colour}
          strokeWidth={2}
          strokeDasharray={dashed ? '4 3' : undefined}
          strokeOpacity={faint ? 0.35 : 1}
        />
      </svg>
      {label}
    </span>
  )
}

interface ChartModel {
  x: (index: number) => number
  y: (value: number) => number
  dates: string[]
  cellPaths: string[]
  meanPath: string
  cellPath: string | null
  band: string | null
  medianPath: string | null
  calendarPath: string | null
  yTicks: number[]
  xTicks: { index: number; label: string }[]
  meanEndY: number
  cellEndY: number | null
  values: {
    mean: (number | null)[]
    cell: (number | null)[] | null
    forecast: (number | null)[]
    lower: (number | null)[]
    upper: (number | null)[]
  }
  sampledFraction: number
  cellCount: number
  base: number
  after: { cx: number; cy: number }[]
  markers: (index: number) => { key: string; cx: number; cy: number; colour: string }[]
}

function buildModel(
  grid: Grid,
  metric: string,
  selectedCell: Cell | null,
  forecast: Forecast | null,
  width: number,
  height: number,
): ChartModel | null {
  const fullMean = grid.field_mean[metric] ?? []
  if (fullMean.every((v) => v === null)) return null

  const hindcastFrom = forecast?.hindcast_from ?? null
  const base = hindcastFrom
    ? grid.dates.filter((d) => d <= hindcastFrom).length
    : grid.dates.length
  const forecastDates = forecast?.dates ?? []
  const dates = [...grid.dates.slice(0, base), ...forecastDates]
  const meanSeries = fullMean.slice(0, base)

  const fullCell = selectedCell
    ? (grid.cells.find((c) => c.row === selectedCell.row && c.col === selectedCell.col)
        ?.metrics[metric] ?? null)
    : null
  const cellSeries = fullCell ? fullCell.slice(0, base) : null

  const forecastSource = fullCell ?? fullMean
  const after: { index: number; value: number }[] = []
  if (hindcastFrom && forecastDates.length > 0) {
    const forecastTimes = forecastDates.map((d) => Date.parse(d))
    for (let i = base; i < grid.dates.length; i += 1) {
      const value = forecastSource[i]
      if (value === null || value === undefined || !Number.isFinite(value)) continue
      const time = Date.parse(grid.dates[i])
      if (time > forecastTimes[forecastTimes.length - 1] + 4 * 86_400_000) break
      let nearest = 0
      for (let j = 1; j < forecastTimes.length; j += 1) {
        if (Math.abs(forecastTimes[j] - time) < Math.abs(forecastTimes[nearest] - time)) {
          nearest = j
        }
      }
      after.push({ index: base + nearest, value })
    }
  }

  let rawMin = Infinity
  let rawMax = -Infinity
  let seen = 0
  const observe = (value: number | null | undefined) => {
    if (value === null || value === undefined || !Number.isFinite(value)) return
    if (value < rawMin) rawMin = value
    if (value > rawMax) rawMax = value
    seen += 1
  }

  for (const value of meanSeries) observe(value)
  for (const cell of grid.cells) for (const value of cell.metrics[metric] ?? []) observe(value)
  if (forecast) {
    for (const value of forecast.lower) observe(value)
    for (const value of forecast.upper) observe(value)
    for (const value of forecast.calendar_median ?? []) observe(value)
  }
  if (seen === 0) return null

  const pad = (rawMax - rawMin) * 0.08 || 0.1
  const min = rawMin - pad
  const max = rawMax + pad

  const innerW = Math.max(100, width - PADDING.left - PADDING.right)
  const innerH = Math.max(60, height - PADDING.top - PADDING.bottom)
  const x = (i: number) =>
    PADDING.left + (dates.length <= 1 ? 0 : (i / (dates.length - 1)) * innerW)
  const y = (v: number) => PADDING.top + innerH - ((v - min) / (max - min)) * innerH

  const line = (series: (number | null)[], offset = 0) => {
    let path = ''
    let pen = false
    series.forEach((value, i) => {
      if (value === null || !Number.isFinite(value)) {
        pen = false
        return
      }
      path += `${pen ? 'L' : 'M'}${x(i + offset).toFixed(1)},${y(value).toFixed(1)}`
      pen = true
    })
    return path
  }

  const stride = Math.max(1, Math.ceil(grid.cells.length / MAX_SPAGHETTI_LINES))
  const sampled = grid.cells.filter((_, index) => index % stride === 0)
  const cellPaths = sampled
    .map((cell) => line((cell.metrics[metric] ?? []).slice(0, base)))
    .filter((p) => p.length > 0)
  const sampledFraction = grid.cells.length > 0 ? sampled.length / grid.cells.length : 1

  let band: string | null = null
  let medianPath: string | null = null
  let calendarPath: string | null = null
  if (forecast && forecast.dates.length > 0) {
    const lastObs = lastFinite(cellSeries ?? meanSeries)
    const upperPts = forecast.upper.map((v, i) => `${x(base + i).toFixed(1)},${y(v).toFixed(1)}`)
    const lowerPts = forecast.lower
      .map((v, i) => `${x(base + i).toFixed(1)},${y(v).toFixed(1)}`)
      .reverse()
    band = `M${upperPts.join('L')}L${lowerPts.join('L')}Z`
    const anchor =
      lastObs === null || base === 0 ? '' : `M${x(base - 1).toFixed(1)},${y(lastObs).toFixed(1)}L`
    medianPath = `${anchor}${forecast.median
      .map((v, i) => `${x(base + i).toFixed(1)},${y(v).toFixed(1)}`)
      .join('L')}`
    if (!anchor) medianPath = `M${medianPath}`
    if (forecast.calendar_median) calendarPath = line(forecast.calendar_median, base) || null
  }

  const yTicks = niceTicks(min, max, 4)
  const step = Math.max(1, Math.ceil(dates.length / 7))
  const xTicks = dates
    .map((d, index) => ({ index, label: shortDate(d) }))
    .filter((_, index) => index % step === 0)

  const meanEnd = lastFinite(meanSeries)
  const cellEnd = cellSeries ? lastFinite(cellSeries) : null

  const padNulls = meanSeries.map(() => null as number | null)
  const forecastPadded: (number | null)[] = [...padNulls, ...(forecast?.median ?? [])]
  const lowerPadded: (number | null)[] = [...padNulls, ...(forecast?.lower ?? [])]
  const upperPadded: (number | null)[] = [...padNulls, ...(forecast?.upper ?? [])]

  return {
    x,
    y,
    dates,
    cellPaths,
    meanPath: line(meanSeries),
    cellPath: cellSeries ? line(cellSeries) : null,
    band,
    medianPath,
    calendarPath,
    yTicks,
    xTicks,
    meanEndY: meanEnd === null ? PADDING.top : y(meanEnd),
    cellEndY: cellEnd === null ? null : y(cellEnd),
    values: {
      mean: meanSeries,
      cell: cellSeries,
      forecast: forecastPadded,
      lower: lowerPadded,
      upper: upperPadded,
    },
    sampledFraction,
    cellCount: grid.cells.length,
    base,
    after: after.map(({ index, value }) => ({ cx: x(index), cy: y(value) })),
    markers: (index: number) => {
      const out: { key: string; cx: number; cy: number; colour: string }[] = []
      const mean = meanSeries[index]
      if (mean !== undefined && mean !== null) {
        out.push({ key: 'mean', cx: x(index), cy: y(mean), colour: 'var(--series-1)' })
      }
      const cell = cellSeries?.[index]
      if (cell !== undefined && cell !== null) {
        out.push({ key: 'cell', cx: x(index), cy: y(cell), colour: 'var(--series-2)' })
      }
      const predicted = forecastPadded[index]
      if (predicted !== undefined && predicted !== null) {
        out.push({ key: 'forecast', cx: x(index), cy: y(predicted), colour: 'var(--series-1)' })
      }
      return out
    },
  }
}

function readout(model: ChartModel, index: number, unit: string): string {
  if (index < 0 || index >= model.dates.length) return ''
  const parts = [model.dates[index]]
  const mean = model.values.mean[index]
  if (mean !== undefined && mean !== null) {
    parts.push(`mean ${mean.toFixed(2)}${unit ? ' ' + unit : ''}`)
  }
  const cell = model.values.cell?.[index]
  if (cell !== undefined && cell !== null) parts.push(`cell ${cell.toFixed(2)}`)
  const predicted = model.values.forecast[index]
  const lo = model.values.lower[index]
  const hi = model.values.upper[index]
  if (predicted !== undefined && predicted !== null) {
    parts.push(
      lo !== null && hi !== null
        ? `forecast ${predicted.toFixed(2)} [${lo.toFixed(2)}–${hi.toFixed(2)}]`
        : `forecast ${predicted.toFixed(2)}`,
    )
  }
  return parts.join(' · ')
}

function lastFinite(series: (number | null)[]): number | null {
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const value = series[i]
    if (value !== null && Number.isFinite(value)) return value
  }
  return null
}

function nearestIndex(count: number, x: (i: number) => number, px: number): number {
  let best = 0
  let bestDistance = Infinity
  for (let i = 0; i < count; i += 1) {
    const distance = Math.abs(x(i) - px)
    if (distance < bestDistance) {
      bestDistance = distance
      best = i
    }
  }
  return best
}

function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count
  if (raw <= 0 || !Number.isFinite(raw)) return [min]
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? magnitude * 10
  const ticks: number[] = []
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t)
  return ticks
}

function formatTick(value: number): string {
  return Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(1)
}

function shortDate(iso: string): string {
  const [, month, day] = iso.split('-')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${Number(day)} ${months[Number(month) - 1] ?? month}`
}
