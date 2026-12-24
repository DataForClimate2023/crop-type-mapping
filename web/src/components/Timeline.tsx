/**
 * Observation date scrubber with cloud-coverage opacity ticks and Sentinel-2 scene info.
 */

import type { SentinelSceneMeta } from '../lib/types'

interface Props {
  dates: string[]
  scenes: SentinelSceneMeta[]
  index: number
  coverage: (index: number) => number
  onChange: (index: number) => void
}

export function Timeline({ dates, scenes, index, coverage, onChange }: Props) {
  if (dates.length === 0) return null
  const scene = scenes[index]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <strong style={{ fontVariantNumeric: 'tabular-nums', fontSize: 13.5 }}>
          {dates[index]}
        </strong>
        <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
          scene {index + 1} of {dates.length} · {(coverage(index) * 100).toFixed(0)}% clear cells
        </span>
        {scene && (
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 11,
              color: 'var(--text-muted)',
              fontVariantNumeric: 'tabular-nums',
            }}
            title={scene.id}
          >
            {scene.platform.toUpperCase().replace('SENTINEL-', 'S')} · {scene.cloudCover}% scene cloud
          </span>
        )}
      </div>

      <input
        type="range"
        min={0}
        max={dates.length - 1}
        value={index}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="Observation date"
        style={{ width: '100%' }}
      />

      <div style={{ display: 'flex', gap: 2, height: 14 }}>
        {dates.map((date, i) => (
          <button
            key={date}
            type="button"
            title={`${date} — ${(coverage(i) * 100).toFixed(0)}% clear${
              scenes[i] ? ` (${scenes[i].cloudCover}% scene cloud)` : ''
            }`}
            onClick={() => onChange(i)}
            aria-label={date}
            aria-current={i === index}
            style={{
              flex: 1,
              minWidth: 0,
              padding: 0,
              border: 'none',
              cursor: 'pointer',
              borderRadius: 2,
              background: i === index ? 'var(--series-1)' : 'var(--axis)',
              opacity: i === index ? 1 : 0.3 + 0.7 * coverage(i),
            }}
          />
        ))}
      </div>
    </div>
  )
}
