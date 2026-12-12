import { describe, expect, it } from 'vitest'

import type { FtirGroup, FtirResult } from '../api'
import { buildFtirOption, foundGroups, ftirPeaksToCsv, type FtirLabels } from './ftir'
import type { XrdSeries } from './xrd'

const labels: FtirLabels = {
  raw: 'Raw',
  smoothed: 'Smoothed',
  baseline: 'Baseline',
  corrected: 'Absorbance',
  peaks: 'Peaks',
  xAxis: 'Wavenumber',
  transmittance: 'T (%)',
  absorbance: 'A',
}

function group(id: string, extra: Partial<FtirGroup> = {}): FtirGroup {
  return {
    id,
    bond: 'C=O',
    name_en: `Group ${id}`,
    name_fa: `گروه ${id}`,
    low: 1700,
    high: 1760,
    strength: 'strong',
    shape: 'sharp',
    kind: 'organic',
    ...extra,
  }
}

const result: FtirResult = {
  y_kind: 'transmittance_percent',
  wavenumber: [1000, 1742, 2982],
  absorbance: [0, 1, 0.2],
  smoothed: [0, 1, 0.2],
  baseline: [0, 0, 0],
  corrected: [0, 1, 0.2],
  clipped: 0,
  peaks: [
    {
      position: 1742,
      height: 1,
      relative_intensity: 100,
      fwhm: 30,
      transmittance: 10,
      groups: ['ester', 'ketone'],
    },
    {
      position: 2982,
      height: 0.2,
      relative_intensity: 20,
      fwhm: 20,
      transmittance: 63.1,
      groups: ['ch', 'missing'],
    },
  ],
  groups: [group('ester', { name_en: 'Ester, carbonyl' }), group('ketone'), group('ch')],
}

function series(option: ReturnType<typeof buildFtirOption>): XrdSeries[] {
  return option.series as XrdSeries[]
}

function points(item: XrdSeries | undefined): number[][] {
  return (item?.data ?? []) as number[][]
}

describe('buildFtirOption', () => {
  it('draws the wavenumbers from high to low', () => {
    const option = buildFtirOption(
      result,
      [100, 10, 63],
      'original',
      'transmittance_percent',
      labels,
    )

    expect(option.xAxis).toMatchObject({
      inverse: true,
      min: 'dataMin',
      max: 'dataMax',
      name: 'Wavenumber',
    })
  })

  it('shows transmittance data in percent, with the baseline turned into percent', () => {
    const option = buildFtirOption(
      result,
      [100, 10, 63],
      'original',
      'transmittance_percent',
      labels,
    )
    const [raw, smoothed, baseline, peaks] = series(option)

    expect(option.yAxis).toMatchObject({ name: 'T (%)' })
    expect(points(raw)[1]).toEqual([1742, 10])
    expect(points(smoothed)[1]?.[1]).toBeCloseTo(10)
    expect(points(baseline)[0]).toEqual([1000, 100])
    // A band in transmittance is a dip, marked at the transmittance of the peak.
    expect(peaks?.data).toEqual([
      { name: '1742', value: [1742, 10] },
      { name: '2982', value: [2982, 63.1] },
    ])
    expect(peaks?.symbolRotate).toBe(0)
    expect(peaks?.labelLayout).toEqual({ hideOverlap: true })
  })

  it('shows a fraction of transmittance in percent too', () => {
    const option = buildFtirOption(result, [1, 0.1, 0.63], 'original', 'transmittance', labels)

    expect(points(series(option)[0])[1]).toEqual([1742, 10])
  })

  it('shows absorbance data as it is, with the peaks on top of the baseline', () => {
    const shifted = { ...result, y_kind: 'absorbance' as const, baseline: [0.1, 0.1, 0.1] }
    const option = buildFtirOption(shifted, [0.1, 1.1, 0.3], 'original', 'absorbance', labels)
    const peaks = series(option)[3]

    expect(option.yAxis).toMatchObject({ name: 'A' })
    expect(points(series(option)[0])[1]).toEqual([1742, 1.1])
    expect(peaks?.data).toEqual([
      { name: '1742', value: [1742, 1.1] },
      { name: '2982', value: [2982, 0.30000000000000004] },
    ])
  })

  it('shows the absorbance without its baseline', () => {
    const option = buildFtirOption(
      result,
      [100, 10, 63],
      'absorbance',
      'transmittance_percent',
      labels,
    )
    const [corrected, peaks] = series(option)

    expect(series(option)).toHaveLength(2)
    expect(points(corrected)).toEqual([
      [1000, 0],
      [1742, 1],
      [2982, 0.2],
    ])
    expect(peaks?.data).toEqual([
      { name: '1742', value: [1742, 1] },
      { name: '2982', value: [2982, 0.2] },
    ])
    expect(peaks?.symbolRotate).toBe(180)
  })
})

describe('foundGroups', () => {
  it('lists the first group of each peak, high wavenumbers first', () => {
    const found = foundGroups(result)

    expect(found.map((item) => [item.group.id, item.peaks])).toEqual([
      ['ch', [2982]],
      ['ester', [1742]],
    ])
  })

  it('puts the peaks of one group together and skips peaks without a group', () => {
    const peak = result.peaks[0]!
    const shared = {
      ...result,
      peaks: [peak, { ...peak, position: 1720 }, { ...peak, position: 800, groups: [] }],
    }

    expect(foundGroups(shared).map((item) => item.peaks)).toEqual([[1742, 1720]])
  })
})

describe('ftirPeaksToCsv', () => {
  it('writes the groups of each peak, likeliest first, and quotes names with a comma', () => {
    const text = ftirPeaksToCsv(result.peaks, result.groups, (item) => item.name_en)

    expect(text.split('\n')).toEqual([
      'wavenumber_cm-1,absorbance,relative_percent,fwhm_cm-1,transmittance_percent,groups',
      '1742,1,100,30,10,"Ester, carbonyl | Group ketone"',
      '2982,0.2,20,20,63.1,Group ch',
    ])
  })

  it('leaves the transmittance empty for absorbance data', () => {
    const peaks = [{ ...result.peaks[1]!, transmittance: null }]

    expect(ftirPeaksToCsv(peaks, result.groups, (item) => item.name_fa).split('\n')[1]).toBe(
      '2982,0.2,20,20,,گروه ch',
    )
  })
})
