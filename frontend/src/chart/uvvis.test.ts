import { describe, expect, it } from 'vitest'

import type { TaucResult, UvVisResult } from '../api'
import {
  buildUvVisOption,
  formatConcentration,
  taucToCsv,
  uvvisPeaksToCsv,
  type UvVisLabels,
} from './uvvis'
import type { XrdSeries } from './xrd'

const labels: UvVisLabels = {
  raw: 'Raw',
  smoothed: 'Smoothed',
  peaks: 'Peaks',
  fit: 'Line',
  baseline: 'Below',
  bandGap: 'Gap',
  wavelength: 'Wavelength',
  energy: 'Energy',
  measured: 'R (%)',
  spectrum: 'F(R)',
  tauc: '(F(R)hν)²',
}

const tauc: TaucResult = {
  transition: 'direct',
  exponent: 2,
  energy: [3.0, 3.2, 3.4, 3.6],
  values: [0.05, 0.1, 0.5, 1],
  fit: {
    low: 3.3,
    high: 3.5,
    points: 10,
    slope: 2,
    intercept: -6.4,
    r_squared: 0.999,
    band_gap: 3.2,
    edge_wavelength: 387.5,
    automatic: true,
  },
  baseline: null,
}

const result: UvVisResult = {
  y_kind: 'reflectance_percent',
  quantity: 'kubelka_munk',
  wavelength: [350, 400, 450],
  values: [2, 1, 0.1],
  smoothed: [2, 1, 0.1],
  clipped: 0,
  peaks: [{ position: 350, energy: 3.542, height: 2, relative_intensity: 100, fwhm: 20 }],
  tauc,
  beer_lambert: null,
}

function series(option: ReturnType<typeof buildUvVisOption>): XrdSeries[] {
  return option.series as XrdSeries[]
}

describe('buildUvVisOption', () => {
  it('shows the data as measured', () => {
    const option = buildUvVisOption({ result, raw: [10, 30, 90] }, 'measured', labels)

    expect(option.yAxis).toMatchObject({ name: 'R (%)' })
    expect(series(option)).toHaveLength(1)
    expect(series(option)[0]?.data).toEqual([
      [350, 10],
      [400, 30],
      [450, 90],
    ])
  })

  it('shows the spectrum with its peaks', () => {
    const option = buildUvVisOption({ result, raw: [10, 30, 90] }, 'spectrum', labels)
    const peaks = series(option)[2]

    const axis = option.xAxis as { name: string; min: (extent: { min: number }) => number }
    expect(axis.name).toBe('Wavelength')
    expect(axis.min({ min: 249.6 })).toBe(249)
    expect(option.yAxis).toMatchObject({ name: 'F(R)' })
    expect(peaks?.data).toEqual([{ name: '350', value: [350, 2] }])
  })

  it('draws the Tauc line down to zero and marks the band gap', () => {
    const option = buildUvVisOption({ result, raw: [10, 30, 90] }, 'tauc', labels)
    const [plot, line, gap] = series(option)

    const axis = option.xAxis as {
      name: string
      min: (extent: { min: number }) => number
      max: (extent: { max: number }) => number
    }
    expect(axis.name).toBe('Energy')
    // The ends of the axis are rounded to a tenth of an electronvolt.
    expect(axis.min({ min: 1.5498 })).toBe(1.5)
    expect(axis.max({ max: 4.9594 })).toBe(5)
    expect(option.yAxis).toMatchObject({ name: '(F(R)hν)²', scale: false })
    expect(plot?.data).toEqual([
      [3.0, 0.05],
      [3.2, 0.1],
      [3.4, 0.5],
      [3.6, 1],
    ])
    // From where the line meets zero to a quarter of its length past its last point.
    expect(line?.data).toEqual([
      [3.2, 0],
      [3.575, expect.closeTo(0.75, 10)],
    ])
    expect(gap?.data).toEqual([{ name: '3.20 eV', value: [3.2, 0] }])
  })

  it('marks the corrected band gap where the line meets the baseline', () => {
    const corrected: TaucResult = {
      ...tauc,
      baseline: { low: 2.6, high: 3.1, slope: 0.1, intercept: -0.2, band_gap: 3.263 },
    }
    const option = buildUvVisOption(
      { result: { ...result, tauc: corrected }, raw: [10, 30, 90] },
      'tauc',
      labels,
    )
    const [, , baseline, gap] = series(option)

    expect(baseline?.data).toEqual([
      [2.6, expect.closeTo(0.06, 10)],
      [3.263, expect.closeTo(0.1263, 10)],
    ])
    expect(gap?.data).toEqual([{ name: '3.26 eV', value: [3.263, expect.closeTo(0.1263, 10)] }])
  })

  it('draws no line when no band gap was found', () => {
    const none = { ...result, tauc: { ...tauc, fit: null } }

    expect(series(buildUvVisOption({ result: none, raw: [1, 2, 3] }, 'tauc', labels))).toHaveLength(
      1,
    )
  })
})

describe('CSV', () => {
  it('writes the peaks with their energy', () => {
    expect(uvvisPeaksToCsv(result.peaks, 'kubelka_munk').split('\n')).toEqual([
      'wavelength_nm,energy_eV,kubelka_munk,relative_percent,fwhm_nm',
      '350,3.542,2,100,20',
    ])
  })

  it('writes the Tauc plot with the line above the band gap and the baseline below it', () => {
    const corrected: TaucResult = {
      ...tauc,
      baseline: { low: 2.9, high: 3.1, slope: 0, intercept: 0.05, band_gap: 3.225 },
    }

    expect(taucToCsv(corrected).split('\n')).toEqual([
      'energy_eV,tauc_direct,line,baseline',
      '3,0.05,,0.05',
      '3.2,0.1,0,0.05',
      '3.4,0.5,0.4,',
      '3.6,1,0.8,',
    ])
  })
})

it('writes a concentration in a readable unit', () => {
  expect(formatConcentration(0.25)).toBe('0.250 mol/L')
  expect(formatConcentration(0.0021)).toBe('2.10 mmol/L')
  expect(formatConcentration(1e-5)).toBe('10.0 µmol/L')
})
