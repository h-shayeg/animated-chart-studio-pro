import { describe, expect, it } from 'vitest'

import type { PlBand, PlResult } from '../api'
import { buildPlOption, mainBand, plBandsToCsv, type PlLabels } from './pl'
import type { XrdSeries } from './xrd'

const labels: PlLabels = {
  raw: 'Raw',
  smoothed: 'Smoothed',
  baseline: 'Baseline',
  corrected: 'Emission',
  fit: 'Fit',
  band: (number) => `Band ${number}`,
  bands: 'Bands',
  light: 'Light',
  excluded: 'excitation',
  wavelength: 'Wavelength',
  energy: 'Energy',
  intensity: 'Counts',
  intensityEnergy: 'Per eV',
}

function band(extra: Partial<PlBand>): PlBand {
  return {
    position: 400,
    energy: 3.1,
    height: 100,
    relative_intensity: 100,
    fwhm: 20,
    fwhm_energy: 0.155,
    area: 10,
    area_percent: 100,
    fitted: true,
    artifact: null,
    ...extra,
  }
}

const result: PlResult = {
  wavelength: [400, 500, 650],
  despiked: [110, 60, 40],
  spikes: 0,
  smoothed: [110, 60, 40],
  baseline: [10, 10, 10],
  corrected: [100, 50, 30],
  energy: [1.9075, 2.4797, 3.0996],
  energy_intensity: [30, 50, 100],
  fit_axis: 'energy',
  band_shape: 'gaussian',
  fit: [100, 48, 0],
  components: [
    [100, 8, 0],
    [0, 40, 0],
  ],
  fit_energy: [0, 48, 100],
  components_energy: [
    [0, 8, 100],
    [0, 40, 0],
  ],
  r_squared: 0.99,
  bands: [
    band({ position: 400, energy: 3.0996, height: 100 }),
    band({ position: 500, energy: 2.4797, height: 50, area_percent: 0 }),
    band({ position: 650, energy: 1.9075, height: 30, artifact: 'second_order', fitted: false }),
  ],
  integrated: 1234,
  excluded: [[640, 660]],
}

function series(option: ReturnType<typeof buildPlOption>): XrdSeries[] {
  return option.series as XrdSeries[]
}

describe('buildPlOption', () => {
  it('shows the counts with the baseline', () => {
    const option = buildPlOption({ result, raw: [111, 61, 41] }, 'measured', labels)

    expect(series(option).map((item) => item.name)).toEqual(['Raw', 'Smoothed', 'Baseline'])
    expect(series(option)[0]?.data).toEqual([
      [400, 111],
      [500, 61],
      [650, 41],
    ])
  })

  it('shows the bands, the fit and the excitation light on the wavelength axis', () => {
    const option = buildPlOption({ result, raw: [111, 61, 41] }, 'fit', labels)
    const [emission, first, second, fit, marks, light] = series(option)

    expect(series(option)).toHaveLength(6)
    expect([first?.name, second?.name, fit?.name]).toEqual(['Band 1', 'Band 2', 'Fit'])
    expect(fit?.data).toEqual([
      [400, 100],
      [500, 48],
      [650, 0],
    ])
    expect(marks?.data).toEqual([
      { name: '400', value: [400, 100] },
      { name: '500', value: [500, 50] },
    ])
    expect(light?.data).toEqual([{ name: '650', value: [650, 30] }])
    expect(emission?.markArea).toMatchObject({ data: [[{ xAxis: 640 }, { xAxis: 660 }]] })
  })

  it('shows the same on the energy axis', () => {
    const option = buildPlOption({ result, raw: [111, 61, 41] }, 'energy', labels)
    const [emission, , , fit, marks] = series(option)
    const shaded = emission?.markArea as { data: { xAxis: number }[][] } | undefined
    const area = shaded?.data[0]

    expect(option.xAxis).toMatchObject({ name: 'Energy' })
    expect(option.yAxis).toMatchObject({ name: 'Per eV' })
    expect(fit?.data).toEqual([
      [1.9075, 0],
      [2.4797, 48],
      [3.0996, 100],
    ])
    expect(marks?.data).toEqual([
      { name: '3.10', value: [3.0996, 100] },
      { name: '2.48', value: [2.4797, 50] },
    ])
    expect(area?.[0]?.xAxis).toBeCloseTo(1239.841984 / 660)
    expect(area?.[1]?.xAxis).toBeCloseTo(1239.841984 / 640)
  })

  it('draws no fit when nothing was fitted, and no light series without light', () => {
    const plain = { ...result, fit: [], components: [], bands: [result.bands[0]!], excluded: [] }
    const option = buildPlOption({ result: plain, raw: [1, 2, 3] }, 'fit', labels)

    expect(series(option).map((item) => item.name)).toEqual(['Emission', 'Bands'])
    expect(series(option)[0]?.markArea).toBeUndefined()
  })

  it('rounds the ends of the axis', () => {
    const axis = buildPlOption({ result, raw: [1, 2, 3] }, 'energy', labels).xAxis as {
      min: (extent: { min: number }) => number
      max: (extent: { max: number }) => number
    }

    expect(axis.min({ min: 1.9075 })).toBe(1.9)
    expect(axis.max({ max: 3.0996 })).toBe(3.1)
  })
})

it('writes the bands as CSV with their widths in nm and meV', () => {
  expect(plBandsToCsv(result.bands).split('\n')).toEqual([
    'wavelength_nm,energy_eV,fwhm_nm,fwhm_meV,height,relative_percent,area_percent,fitted,light',
    '400,3.0996,20,155,100,100,100,yes,',
    '500,2.4797,20,155,50,100,0,yes,',
    '650,1.9075,20,155,30,100,100,no,second_order',
  ])
})

it('takes the tallest emission band as the main one, never the excitation light', () => {
  const light = band({ position: 325, height: 9999, artifact: 'excitation' })

  expect(mainBand([...result.bands, light])?.position).toBe(400)
  expect(mainBand([light])).toBeNull()
})
