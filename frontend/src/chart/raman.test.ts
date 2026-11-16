import { describe, expect, it } from 'vitest'

import type { RamanResult } from '../api'
import { buildRamanOption, ramanPeaksToCsv, valueAt, type RamanLabels } from './raman'

const labels: RamanLabels = {
  raw: 'Raw',
  smoothed: 'Smoothed',
  baseline: 'Baseline',
  corrected: 'Corrected',
  fit: 'Fit',
  peaks: 'Peaks',
  xAxis: 'Shift',
  yAxis: 'Intensity',
}

const peak = {
  position: 144,
  height: 1010,
  relative_intensity: 100,
  fwhm: 9.9,
  area: 15700,
  fitted: true,
}

const result: RamanResult = {
  shift: [100, 144, 200],
  despiked: [210, 1220, 230],
  spikes: 0,
  smoothed: [210, 1220, 230],
  baseline: [200, 210, 220],
  corrected: [10, 1010, 10],
  fit: [12, 1008, 11],
  peaks: [peak],
  carbon: null,
}

describe('valueAt', () => {
  it('reads between the two nearest points and stays at the ends', () => {
    expect(valueAt(result.shift, result.baseline, 122)).toBe(205)
    expect(valueAt(result.shift, result.baseline, 144)).toBe(210)
    expect(valueAt(result.shift, result.baseline, 50)).toBe(200)
    expect(valueAt(result.shift, result.baseline, 500)).toBe(220)
  })
})

describe('ramanPeaksToCsv', () => {
  it('writes one row for each peak', () => {
    expect(ramanPeaksToCsv(result.peaks)).toBe(
      'raman_shift_cm-1,height,relative_percent,fwhm_cm-1,area,fitted\n144,1010,100,9.9,15700,yes',
    )
  })

  it('adds the material and quotes a name that holds a comma', () => {
    const peaks = [peak, { ...peak, position: 200, fitted: false }]
    const text = ramanPeaksToCsv(peaks, ['Graphite, natural (C)', null])

    expect(text.split('\n')).toEqual([
      'raman_shift_cm-1,height,relative_percent,fwhm_cm-1,area,fitted,material',
      '144,1010,100,9.9,15700,yes,"Graphite, natural (C)"',
      '200,1010,100,9.9,15700,no,',
    ])
  })
})

describe('buildRamanOption', () => {
  it('shows the raw data, the smoothed curve and the baseline, with peaks on the curve', () => {
    const option = buildRamanOption(result, [205, 1300, 228], 'original', labels)

    expect(option.series.map((series) => series.name)).toEqual([
      'Raw',
      'Smoothed',
      'Baseline',
      'Peaks',
    ])
    expect(option.series[0]?.data[1]).toEqual([144, 1300])
    const marker = option.series[3]?.data[0] as { value: number[] }
    expect(marker.value).toEqual([144, 1220])
  })

  it('shows the corrected curve and the fitted bands when the baseline is removed', () => {
    const option = buildRamanOption(result, [205, 1300, 228], 'corrected', labels)

    expect(option.series.map((series) => series.name)).toEqual(['Corrected', 'Fit', 'Peaks'])
    const marker = option.series[2]?.data[0] as { value: number[] }
    expect(marker.value).toEqual([144, 1010])
  })

  it('leaves the fitted bands out when no fit was made', () => {
    const option = buildRamanOption({ ...result, fit: null }, [205, 1300, 228], 'corrected', labels)

    expect(option.series.map((series) => series.name)).toEqual(['Corrected', 'Peaks'])
  })
})
