import { expect, it } from 'vitest'

import type { MsAdduct, MsResult } from '../api'
import { adductLabel, buildMsOption, msPatternToCsv, msPeaksToCsv, mzDecimals } from './ms'

const ADDUCT: MsAdduct = {
  name: '[M+H]+',
  charge: 1,
  mz: 195.08765,
  pattern: [
    { mz: 195.08765, relative: 1, observed_mz: 195.08794, observed_relative: 1, error_ppm: 1.49 },
    { mz: 196.0907, relative: 0.1, observed_mz: null, observed_relative: null, error_ppm: null },
  ],
  found: true,
  error_ppm: 1.49,
  score: 0.98,
  intensity: 1000,
}

function makeResult(mode: 'profile' | 'centroid' = 'profile'): MsResult {
  return {
    mz: [195.0, 195.08794, 196.0],
    intensity: [0, 1000, 0],
    mode,
    polarity: 'positive',
    floor: 5,
    base_mz: 195.08794,
    base_intensity: 1000,
    peaks: [
      {
        mz: 195.08794,
        intensity: 1000,
        relative: 100,
        width: 0.0065,
        resolution: 30013.5,
        charge: 1,
        cluster: 0,
      },
    ],
    found: 1,
    clusters: [{ mz: 195.08794, charge: 1, peaks: 2, intensity: 1100, halogens: null }],
    neutral_masses: [],
    formula: {
      formula: 'C8H10N4O2',
      monoisotopic_mass: 194.08038,
      average_mass: 194.19,
      adducts: [ADDUCT],
      best: 0,
    },
    tolerance: 10,
    tolerance_unit: 'ppm',
    min_intensity: 1,
    max_charge: 3,
  }
}

const LABELS = {
  spectrum: 'Spectrum',
  expected: (name: string) => `${name}, expected`,
  xAxis: 'm/z',
  yAxis: 'Intensity',
}

it('writes adducts as chemists do', () => {
  expect(adductLabel('[M+H]+')).toBe('[M+H]⁺')
  expect(adductLabel('[M-H]-')).toBe('[M−H]⁻')
  expect(adductLabel('[M+2H]2+')).toBe('[M+2H]²⁺')
  expect(adductLabel('[M]+.')).toBe('[M]⁺•')
  expect(adductLabel('[M+NH4]+')).toBe('[M+NH₄]⁺')
})

it('draws the spectrum, names its largest peaks and hangs the expected pattern below', () => {
  const result = makeResult()
  const option = buildMsOption({ result, raw: result.intensity }, LABELS, ADDUCT)

  expect(option.series).toHaveLength(3)
  expect(option.series[0]).toMatchObject({ sampling: 'lttb' })
  const expected = option.series[2]?.data as number[][]
  expect(expected.slice(0, 3)).toEqual([
    [195.08765, 0],
    [195.08765, -1000],
    [195.08765, 0],
  ])
  expect(option.legend).toMatchObject({ data: ['Spectrum', '[M+H]⁺, expected'] })
  const axis = option.xAxis as {
    min: (r: { min: number }) => number
    max: (r: { max: number }) => number
  }
  expect(axis.min({ min: 158.949893 })).toBe(158)
  expect(axis.max({ max: 532.312332 })).toBe(533)
})

it('draws centroids as sticks with one decimal for unit masses', () => {
  const result = {
    ...makeResult('centroid'),
    mz: [146, 148],
    intensity: [100, 64],
    peaks: [{ ...makeResult().peaks[0]!, mz: 146, width: null, resolution: null }],
  }
  const option = buildMsOption({ result, raw: result.intensity }, LABELS, null)

  expect(option.series).toHaveLength(2)
  const sticks = (option.series[0]?.data ?? []) as number[][]
  expect(sticks.slice(0, 3)).toEqual([
    [146, 0],
    [146, 100],
    [146, 0],
  ])
  expect(mzDecimals(result)).toBe(1)
})

it('writes the peaks and the pattern as CSV', () => {
  expect(msPeaksToCsv(makeResult()).split('\n')).toEqual([
    'mz,intensity,relative_percent,width,resolution,charge,cluster',
    '195.08794,1000,100,0.0065,30014,1,0',
  ])
  expect(msPatternToCsv(ADDUCT).split('\n')[2]).toBe('196.0907,0.1,,,')
})
