/**
 * Accessible weakest-first cell table — WCAG twin of the spatial grid.
 * Clicking any row highlights that cell on the map and plots its time series.
 */

import { metricInfo } from '../lib/scales'
import type { Cell, Grid } from '../lib/types'

interface Props {
  grid: Grid
  metric: string
  dateIndex: number
  selectedCell: Cell | null
  onSelectCell: (cell: Cell) => void
}

export function CellTable({ grid, metric, dateIndex, selectedCell, onSelectCell }: Props) {
  const info = metricInfo(metric)
  const mean = grid.field_mean[metric]?.[dateIndex] ?? null

  const rows = grid.cells
    .map((cell) => ({
      cell,
      row: cell.row,
      col: cell.col,
      coverage: cell.coverage,
      extrapolated: cell.extrapolated,
      value: cell.metrics[metric]?.[dateIndex] ?? null,
    }))
    .sort((a, b) => (a.value === null ? 1 : b.value === null ? -1 : a.value - b.value))

  return (
    <div
      style={{
        maxHeight: 240,
        minHeight: 150,
        flexShrink: 0,
        overflow: 'auto',
        border: '1px solid var(--border)',
        borderRadius: 5,
      }}
    >
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: 11.5,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <caption
          style={{
            textAlign: 'left',
            padding: '6px 8px',
            color: 'var(--text-secondary)',
            captionSide: 'top',
            background: 'var(--surface-sunken)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          {info.label} per cell on {grid.dates[dateIndex]}, weakest first
          {mean !== null && ` · parcel mean ${mean.toFixed(2)}`}
        </caption>
        <thead>
          <tr style={{ borderBottom: '1px solid var(--border)' }}>
            <th style={cellStyle('left')}>Cell</th>
            <th style={cellStyle('right')}>{info.label}</th>
            <th style={cellStyle('right')}>vs mean</th>
            <th style={cellStyle('right')}>In parcel</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isSelected =
              selectedCell?.row === row.row && selectedCell?.col === row.col
            return (
              <tr
                key={`${row.row}-${row.col}`}
                onClick={() => onSelectCell(row.cell)}
                style={{
                  borderBottom: '1px solid var(--gridline)',
                  cursor: 'pointer',
                  background: isSelected ? 'var(--badge-sample-bg)' : undefined,
                }}
              >
                <td style={cellStyle('left')}>
                  {row.row}·{row.col}
                  {row.extrapolated ? ' (rim)' : ''}
                </td>
                <td style={cellStyle('right')}>
                  {row.value === null ? '—' : row.value.toFixed(2)}
                </td>
                <td
                  style={{
                    ...cellStyle('right'),
                    color:
                      row.value !== null && mean !== null && row.value - mean < -0.15
                        ? 'var(--status-critical)'
                        : 'var(--text-secondary)',
                  }}
                >
                  {row.value === null || mean === null
                    ? '—'
                    : `${row.value - mean >= 0 ? '+' : ''}${(row.value - mean).toFixed(2)}`}
                </td>
                <td style={cellStyle('right')}>{(row.coverage * 100).toFixed(0)}%</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function cellStyle(align: 'left' | 'right'): React.CSSProperties {
  return { textAlign: align, padding: '4px 8px', color: 'var(--text-secondary)' }
}
