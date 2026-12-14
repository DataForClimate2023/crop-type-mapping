/**
 * Inline hindcast evaluation bar comparing the Season Forecaster against the
 * Anchored Crop Calendar and Persistence (MAE, CRPS, 80% coverage, skill gain %).
 */

import type { ForecastSkill } from '../lib/types'

interface Props {
  skill: ForecastSkill
  metricLabel: string
}

export function ForecastMetricsBar({ skill, metricLabel }: Props) {
  const gainPositive = skill.gain_vs_anchored_pct >= 0
  return (
    <div
      style={{
        display: 'flex',
        gap: 14,
        flexWrap: 'wrap',
        alignItems: 'center',
        padding: '6px 10px',
        marginTop: 6,
        borderRadius: 5,
        background: 'var(--surface-sunken)',
        fontSize: 11.5,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
        Hindcast verification ({skill.n_truth} held-out scenes)
      </span>
      <span>
        Season forecaster MAE <strong>{skill.season_mae.toFixed(2)}</strong> {metricLabel}
      </span>
      <span>
        CRPS <strong>{skill.season_crps.toFixed(2)}</strong>
      </span>
      <span>
        80% band covers <strong>{skill.season_coverage_80}%</strong>
      </span>
      <span style={{ color: 'var(--text-secondary)' }}>
        Anchored calendar MAE {skill.anchored_mae.toFixed(2)} · Persistence MAE{' '}
        {skill.persistence_mae.toFixed(2)}
      </span>
      <span
        style={{
          marginLeft: 'auto',
          fontWeight: 600,
          color: gainPositive ? 'var(--status-good)' : 'var(--status-warning)',
        }}
      >
        {gainPositive ? '+' : ''}
        {skill.gain_vs_anchored_pct.toFixed(1)}% vs anchored calendar
      </span>
    </div>
  )
}
