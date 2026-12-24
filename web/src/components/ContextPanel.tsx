/**
 * Weather, soil profile, crop rotation, and Sentinel-2 STAC overpass log.
 *
 * Uses four stacked small-multiple SVG charts sharing one time axis (never dual y-axes,
 * which invent false visual correlations). Displays explicit Live vs Fallback badges for
 * Open-Meteo ERA5 and ISRIC SoilGrids v2.0.
 */

import { useEffect, useMemo, useRef, useState } from 'react'

import type { Context, SentinelSceneMeta } from '../lib/types'

const PADDING = { top: 8, right: 10, bottom: 18, left: 42 }
const PANEL_HEIGHT = 86

interface Props {
  context: Context
  markerDate: string | null
  scenes: SentinelSceneMeta[]
}

export function ContextPanel({ context, markerDate, scenes }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const weather = context.weather[0]

  if (!weather || weather.dates.length === 0) {
    return (
      <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
        No weather data available for this coordinate.
      </p>
    )
  }

  const dates = weather.dates
  const markerIndex = markerDate ? dates.indexOf(markerDate) : -1
  const active = hover ?? (markerIndex >= 0 ? markerIndex : null)

  return (
    <section
      style={{ display: 'flex', flexDirection: 'column', gap: 11 }}
      onMouseLeave={() => setHover(null)}
    >
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span className={`badge ${weather.provenance === 'live' ? 'badge-live' : 'badge-sample'}`}>
          <span className="badge-dot" />
          {weather.provenance === 'live' ? 'Live Open-Meteo ERA5' : 'SEA Monsoon Fallback'}
        </span>
        {context.soil[0] && (
          <span
            className={`badge ${context.soil[0].provenance === 'live' ? 'badge-live' : 'badge-sample'}`}
          >
            <span className="badge-dot" />
            {context.soil[0].provenance === 'live' ? 'Live SoilGrids v2.0' : 'Regional Soil Profile'}
          </span>
        )}
      </div>

      <SmallMultiple
        title="Air temperature"
        unit="°C"
        dates={dates}
        active={active}
        onHover={setHover}
        band={{
          lower: weather.variables.temperature_2m_min ?? [],
          upper: weather.variables.temperature_2m_max ?? [],
        }}
        line={weather.variables.temperature_2m_mean ?? []}
        readoutLabel={(i) => {
          const lo = weather.variables.temperature_2m_min?.[i]
          const hi = weather.variables.temperature_2m_max?.[i]
          return lo != null && hi != null ? `${lo.toFixed(1)}–${hi.toFixed(1)} °C` : '—'
        }}
      />

      <SmallMultiple
        title="Monsoon precipitation"
        unit="mm/day"
        dates={dates}
        active={active}
        onHover={setHover}
        bars={weather.variables.precipitation_sum ?? []}
        readoutLabel={(i) => {
          const value = weather.variables.precipitation_sum?.[i]
          return value != null ? `${value.toFixed(1)} mm` : '—'
        }}
      />

      {context.derived.gdd_cumulative && (
        <SmallMultiple
          title="Cumulative tropical GDD"
          unit="°C·d, base 10"
          dates={dates}
          active={active}
          onHover={setHover}
          line={context.derived.gdd_cumulative}
          zeroBased
          readoutLabel={(i) => {
            const value = context.derived.gdd_cumulative?.[i]
            return value != null ? `${value.toFixed(0)} °C·d` : '—'
          }}
        />
      )}

      {weather.variables.soil_moisture_0_to_7cm_mean && (
        <SmallMultiple
          title="Topsoil moisture, 0–7 cm"
          unit="m³/m³"
          dates={dates}
          active={active}
          onHover={setHover}
          line={weather.variables.soil_moisture_0_to_7cm_mean}
          readoutLabel={(i) => {
            const value = weather.variables.soil_moisture_0_to_7cm_mean?.[i]
            return value != null ? value.toFixed(3) : '—'
          }}
        />
      )}

      <SoilSummary context={context} />
      <CropRotation context={context} />
      {scenes.length > 0 && <SceneCatalog scenes={scenes} />}
    </section>
  )
}

interface PanelProps {
  title: string
  unit: string
  dates: string[]
  active: number | null
  onHover: (index: number | null) => void
  line?: (number | null)[]
  bars?: (number | null)[]
  band?: { lower: (number | null)[]; upper: (number | null)[] }
  zeroBased?: boolean
  readoutLabel: (index: number) => string
}

function SmallMultiple({
  title,
  unit,
  dates,
  active,
  onHover,
  line,
  bars,
  band,
  zeroBased,
  readoutLabel,
}: PanelProps) {
  const wrapRef = useRef<HTMLElement>(null)
  const [width, setWidth] = useState(420)

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const update = () => {
      if (node.clientWidth > 120) setWidth(node.clientWidth)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(node)
    return () => ro.disconnect()
  }, [])

  const model = useMemo(() => {
    const finite: number[] = []
    for (const series of [line, bars, band?.lower, band?.upper]) {
      for (const value of series ?? []) {
        if (value !== null && Number.isFinite(value)) finite.push(value)
      }
    }
    if (finite.length === 0) return null

    const rawMin = zeroBased || bars ? Math.min(0, ...finite) : Math.min(...finite)
    const rawMax = Math.max(...finite)
    const pad = (rawMax - rawMin) * 0.06 || 1
    const min = rawMin - (bars || zeroBased ? 0 : pad)
    const max = rawMax + pad

    const innerW = Math.max(80, width - PADDING.left - PADDING.right)
    const innerH = PANEL_HEIGHT - PADDING.top - PADDING.bottom
    const x = (i: number) =>
      PADDING.left + (dates.length <= 1 ? 0 : (i / (dates.length - 1)) * innerW)
    const y = (v: number) => PADDING.top + innerH - ((v - min) / (max - min)) * innerH
    return { x, y, min, max, innerW }
  }, [line, bars, band, dates.length, width, zeroBased])

  if (!model) return null
  const { x, y, min, max, innerW } = model

  const path = (series: (number | null)[]) => {
    let d = ''
    let pen = false
    series.forEach((value, i) => {
      if (value === null || !Number.isFinite(value)) {
        pen = false
        return
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(value).toFixed(1)}`
      pen = true
    })
    return d
  }

  const barWidth = Math.max(0.8, innerW / Math.max(1, dates.length) - 0.35)

  return (
    <figure ref={wrapRef} style={{ margin: 0 }}>
      <figcaption
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 11,
          color: 'var(--text-secondary)',
          marginBottom: 2,
        }}
      >
        <span>
          {title} <span style={{ color: 'var(--text-muted)' }}>({unit})</span>
        </span>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}>
          {active !== null ? `${dates[active]} · ${readoutLabel(active)}` : ''}
        </span>
      </figcaption>

      <svg
        width="100%"
        height={PANEL_HEIGHT}
        viewBox={`0 0 ${width} ${PANEL_HEIGHT}`}
        role="img"
        aria-label={`${title} in ${unit}`}
        style={{ display: 'block' }}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          const px = ((event.clientX - rect.left) / rect.width) * width
          const index = Math.round(((px - PADDING.left) / innerW) * (dates.length - 1))
          onHover(Math.min(dates.length - 1, Math.max(0, index)))
        }}
      >
        {[min, max].map((tick) => (
          <g key={tick}>
            <line
              x1={PADDING.left}
              x2={width - PADDING.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--gridline)"
              strokeWidth={1}
            />
            <text
              x={PADDING.left - 5}
              y={y(tick) + 3}
              textAnchor="end"
              fontSize={9}
              fill="var(--text-muted)"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {Math.abs(tick) >= 100 ? tick.toFixed(0) : tick.toFixed(1)}
            </text>
          </g>
        ))}

        {band && (
          <path
            d={`${path(band.upper)}L${band.lower
              .map((v, i) => (v === null ? '' : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
              .filter(Boolean)
              .reverse()
              .join('L')}Z`}
            fill="var(--series-1)"
            fillOpacity={0.18}
            stroke="none"
          />
        )}

        {bars?.map((value, i) =>
          value === null || value <= 0 ? null : (
            <rect
              key={i}
              x={x(i) - barWidth / 2}
              y={y(value)}
              width={barWidth}
              height={Math.max(0.5, y(min) - y(value))}
              fill="var(--series-1)"
              fillOpacity={0.85}
            />
          ),
        )}

        {line && <path d={path(line)} fill="none" stroke="var(--series-1)" strokeWidth={1.5} />}

        {active !== null && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={PADDING.top}
            y2={PANEL_HEIGHT - PADDING.bottom}
            stroke="var(--text-secondary)"
            strokeWidth={1}
            strokeOpacity={0.5}
          />
        )}

        <line
          x1={PADDING.left}
          x2={width - PADDING.right}
          y1={PANEL_HEIGHT - PADDING.bottom}
          y2={PANEL_HEIGHT - PADDING.bottom}
          stroke="var(--axis)"
          strokeWidth={1}
        />
        {[0, Math.floor(dates.length / 2), dates.length - 1].map((i) => (
          <text
            key={i}
            x={x(i)}
            y={PANEL_HEIGHT - 4}
            textAnchor={i === 0 ? 'start' : i === dates.length - 1 ? 'end' : 'middle'}
            fontSize={9}
            fill="var(--text-muted)"
          >
            {dates[i]?.slice(5)}
          </text>
        ))}
      </svg>
    </figure>
  )
}

function SoilSummary({ context }: { context: Context }) {
  const soil = context.soil[0]
  if (!soil) return null

  const rows: { label: string; value: string }[] = []
  const site = soil.site
  const num = (key: string) => (typeof site[key] === 'number' ? (site[key] as number) : null)

  const clay = num('clay_0_30cm')
  const silt = num('silt_0_30cm')
  const sand = num('sand_0_30cm')
  if (clay !== null && silt !== null && sand !== null) {
    rows.push({
      label: 'Texture 0–30 cm',
      value: `${clay.toFixed(0)}% clay · ${silt.toFixed(0)}% silt · ${sand.toFixed(0)}% sand`,
    })
  }
  const awc = num('awc_0_30cm_mm')
  if (awc !== null) rows.push({ label: 'Plant-available water', value: `${awc.toFixed(0)} mm` })
  const soc = num('soc_0_30cm')
  if (soc !== null) rows.push({ label: 'Organic carbon', value: `${soc.toFixed(1)} g/kg` })
  const ph = num('phh2o_0_30cm')
  if (ph !== null) rows.push({ label: 'Soil pH (H₂O)', value: ph.toFixed(1) })
  if (typeof site.soil_class === 'string') {
    rows.push({ label: 'Basin soil class', value: site.soil_class })
  }

  return (
    <div>
      <h3 style={{ fontSize: 12, margin: '4px 0 4px', color: 'var(--text-secondary)' }}>
        Soil profile (0–30 cm)
      </h3>
      <dl
        style={{
          margin: 0,
          display: 'grid',
          gridTemplateColumns: 'auto 1fr',
          gap: '3px 12px',
          fontSize: 12,
        }}
      >
        {rows.map((row) => (
          <div key={row.label} style={{ display: 'contents' }}>
            <dt style={{ color: 'var(--text-muted)' }}>{row.label}</dt>
            <dd style={{ margin: 0 }}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function CropRotation({ context }: { context: Context }) {
  if (context.crops.length === 0) return null
  return (
    <div>
      <h3 style={{ fontSize: 12, margin: '4px 0 4px', color: 'var(--text-secondary)' }}>
        Crop rotation history
      </h3>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', fontSize: 12 }}>
        {[...context.crops].reverse().map((crop) => (
          <li
            key={crop.year}
            style={{
              display: 'flex',
              gap: 8,
              borderBottom: '1px solid var(--gridline)',
              padding: '3px 0',
            }}
          >
            <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted)' }}>
              {crop.year}
            </span>
            <span>{crop.crop_name}</span>
            <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: 11 }}>
              {crop.irrigated ? 'irrigated' : 'rainfed'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SceneCatalog({ scenes }: { scenes: SentinelSceneMeta[] }) {
  return (
    <details style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 500 }}>
        Sentinel-2 L2A scenes ({scenes.length} usable overpasses)
      </summary>
      <div style={{ maxHeight: 150, overflow: 'auto', marginTop: 6 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontVariantNumeric: 'tabular-nums' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
              <th style={{ padding: '2px 4px' }}>Date</th>
              <th style={{ padding: '2px 4px' }}>Sensor</th>
              <th style={{ padding: '2px 4px', textAlign: 'right' }}>Cloud</th>
            </tr>
          </thead>
          <tbody>
            {scenes.map((s) => (
              <tr key={s.id} style={{ borderBottom: '1px solid var(--gridline)' }}>
                <td style={{ padding: '2px 4px' }}>{s.date}</td>
                <td style={{ padding: '2px 4px' }}>{s.platform.toUpperCase()}</td>
                <td style={{ padding: '2px 4px', textAlign: 'right' }}>{s.cloudCover}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
