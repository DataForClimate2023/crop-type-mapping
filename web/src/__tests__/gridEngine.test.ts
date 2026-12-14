import { describe, expect, it } from 'vitest'

import { buildParcelGrid, clipPolygonToRect } from '../lib/gridEngine'
import { createCustomParcel, getParcelsForRegion, polygonAreaHa } from '../lib/seaParcels'

describe('gridEngine & seaParcels', () => {
  it('clips every cell strictly inside parcel bounds and extrapolates edge-buffer rim cells', () => {
    const parcel = getParcelsForRegion('chao_phraya', 2024).features[0]
    const grid = buildParcelGrid({
      parcel,
      start: '2024-06-01',
      end: '2024-12-15',
      cellSizeM: 30,
      edgeBufferM: 20,
      metrics: ['lai', 'cire', 'ndvi', 'ndmi', 'fapar'],
      stacScenes: null,
      stacLive: false,
    })

    expect(grid.cells.length).toBeGreaterThan(10)
    expect(grid.dates.length).toBeGreaterThanOrEqual(6)
    expect(grid.extrapolated_cells).toBeGreaterThan(0)

    const [minLon, minLat, maxLon, maxLat] = grid.bounds
    for (const cell of grid.cells) {
      expect(cell.polygon[0].length).toBeGreaterThanOrEqual(4)
      for (const [lon, lat] of cell.polygon[0]) {
        expect(lon).toBeGreaterThanOrEqual(minLon - 1e-6)
        expect(lon).toBeLessThanOrEqual(maxLon + 1e-6)
        expect(lat).toBeGreaterThanOrEqual(minLat - 1e-6)
        expect(lat).toBeLessThanOrEqual(maxLat + 1e-6)
      }
    }
  })

  it('clips a square polygon to a sub-rectangle cleanly', () => {
    const square: [number, number][] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ]
    const clipped = clipPolygonToRect(square, 1, 1, 3, 3)
    expect(clipped.length).toBe(5)
    for (const [x, y] of clipped) {
      expect(x).toBeGreaterThanOrEqual(1)
      expect(x).toBeLessThanOrEqual(2)
      expect(y).toBeGreaterThanOrEqual(1)
      expect(y).toBeLessThanOrEqual(2)
    }
  })

  it('computes accurate hectare area for a custom drawn Southeast Asia parcel', () => {
    const parcel = createCustomParcel(
      [
        [105.28, 10.28],
        [105.282, 10.28],
        [105.282, 10.282],
        [105.28, 10.282],
      ],
      'SEA-RICE-WS',
      'mekong_delta',
    )
    const ha = polygonAreaHa(parcel.geometry)
    // ~219m x 222m = ~4.86 ha
    expect(ha).toBeGreaterThan(4.5)
    expect(ha).toBeLessThan(5.2)
    expect(parcel.properties.country).toBe('Vietnam')
  })
})
