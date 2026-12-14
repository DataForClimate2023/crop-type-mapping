import { describe, expect, it } from 'vitest'

import { runCropForecast } from '../lib/forecastEngine'
import { buildParcelGrid } from '../lib/gridEngine'
import { METRICS } from '../lib/scales'
import { getParcelsForRegion } from '../lib/seaParcels'

describe('forecastEngine', () => {
  it('produces monotonic p10 <= p50 <= p90 quantiles and hindcast skill metrics on a completed Mekong rice season', () => {
    const collection = getParcelsForRegion('mekong_delta', 2024)
    const parcel = collection.features[0] // SEA-RICE-WS
    const grid = buildParcelGrid({
      parcel,
      start: '2024-01-01',
      end: '2024-05-15',
      cellSizeM: 30,
      edgeBufferM: 10,
      metrics: METRICS.map((m) => m.key),
      stacScenes: null,
      stacLive: false,
    })

    const forecast = runCropForecast({
      dates: grid.dates,
      values: grid.field_mean.lai,
      metric: 'lai',
      cropCode: parcel.properties.crop_code,
      horizonSteps: 0,
      useWeather: false,
      history: {
        lat: 10.285,
        lon: 105.285,
        metric: 'lai',
        dates: ['2021-06-15', '2022-06-15', '2023-06-15'],
        values: [0.3, 0.25, 0.35],
        crops: { '2021': 'SEA-RICE-WS', '2022': 'SEA-RICE-SA', '2023': 'SEA-RICE-WS' },
        seasons: 3,
        mean_anomaly: 0.3,
        attributions: [],
      },
      context: null,
    })

    expect(forecast.model).toBe('crop_season')
    expect(forecast.hindcast_from).not.toBeNull()
    expect(forecast.dates.length).toBeGreaterThanOrEqual(3)
    expect(forecast.skill).not.toBeNull()
    expect(forecast.skill!.n_truth).toBeGreaterThanOrEqual(2)
    expect(forecast.skill!.season_mae).toBeGreaterThanOrEqual(0)

    for (let i = 0; i < forecast.dates.length; i += 1) {
      expect(forecast.lower[i]).toBeGreaterThanOrEqual(0)
      expect(forecast.lower[i]).toBeLessThanOrEqual(forecast.median[i] + 1e-6)
      expect(forecast.median[i]).toBeLessThanOrEqual(forecast.upper[i] + 1e-6)
    }
  })

  it('respects fixed-horizon requests and falls back cleanly for unknown crop codes', () => {
    const dates = ['2024-06-01', '2024-06-11', '2024-06-21', '2024-07-01', '2024-07-11']
    const values = [1.2, 2.0, 2.8, 3.6, 4.1]

    const fallback = runCropForecast({
      dates,
      values,
      metric: 'lai',
      cropCode: 'UNKNOWN-CROP',
      horizonSteps: 6,
    })

    expect(fallback.model).toBe('double_logistic')
    expect(fallback.dates).toHaveLength(6)
    expect(fallback.median).toHaveLength(6)
  })
})
