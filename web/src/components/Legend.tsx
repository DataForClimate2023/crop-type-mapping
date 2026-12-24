/** Continuous / diverging scale legend with adaptive numeric precision. */

import { legendStops, metricInfo, precisionFor } from '../lib/scales'
import type { ColourMode } from '../lib/types'

interface Props {
  mode: ColourMode
  metric: string
  domain: [number, number]
  extent: number
}

export function Legend({ mode, metric, domain, extent }: Props) {
  const info = metricInfo(metric)
  const stops = legendStops(mode, domain, extent)
  const digits = precisionFor(mode === 'absolute' ? domain[1] - domain[0] : 2 * extent)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 500 }}>
        {mode === 'absolute'
          ? `${info.label}${info.unit ? ` (${info.unit})` : ''} — fixed season domain`
          : `${info.label} deviation from parcel mean`}
      </span>
      <div style={{ display: 'flex', gap: 2 }}>
        {stops.map((stop, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center' }}>
            <div
              style={{
                height: 12,
                background: stop.colour,
                borderRadius:
                  i === 0 ? '3px 0 0 3px' : i === stops.length - 1 ? '0 3px 3px 0' : 0,
              }}
            />
            <span
              style={{
                fontSize: 10,
                color: 'var(--text-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {mode === 'deviation' && stop.value > 0 ? '+' : ''}
              {stop.value.toFixed(digits)}
            </span>
          </div>
        ))}
      </div>
      {mode === 'deviation' && (
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Red is below parcel average (drainage, salinity, or management stress) · Blue is above.
        </span>
      )}
    </div>
  )
}
