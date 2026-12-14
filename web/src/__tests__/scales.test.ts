import { describe, expect, it } from 'vitest'

import {
  absoluteColour,
  absoluteDomain,
  defaultDateIndex,
  deviationColour,
  deviationExtent,
} from '../lib/scales'

describe('scales', () => {
  it('maps zero deviation to the neutral grey midpoint and negative to red', () => {
    expect(deviationColour(0, 1)).toBe('#f0efec')
    expect(deviationColour(-1, 1)).toBe('#621b1a')
    expect(deviationColour(1, 1)).toBe('#0d366b')
  })

  it('computes finite absolute domain across ragged series and falls back when flat', () => {
    expect(absoluteDomain([[null, 0.5, 4.2], [1.1, null]], [0, 6])).toEqual([0.5, 4.2])
    expect(absoluteDomain([[2, 2], [2, null]], [0, 6])).toEqual([0, 6])
  })

  it('uses 95th percentile for deviation extent so one outlier does not flatten scale', () => {
    const values = [...Array(20).fill(0.2), 9.9]
    expect(deviationExtent(values)).toBeCloseTo(0.2, 5)
  })

  it('picks peak value among well-observed dates for defaultDateIndex', () => {
    const mean = [1.0, 5.5, 4.8, 2.0]
    const cov = [0.9, 0.2, 0.85, 0.95]
    // index 1 has higher value (5.5) but low coverage (0.2), so index 2 (4.8) wins
    expect(defaultDateIndex(mean, (i) => cov[i], 0.6)).toBe(2)
    expect(absoluteColour(0, [0, 5])).toBe('#cde2fb')
  })
})
