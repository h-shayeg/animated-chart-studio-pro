import { expect, it } from 'vitest'

import type { NmrResult, NmrSignal } from '../api'
import { buildNmrOption, integralCurve, nmrSignalsToCsv, nmrSpectrumToCsv } from './nmr'

function signal(extra: Partial<NmrSignal>): NmrSignal {
  return {
    shift: 3.83,
    start: 3.8,
    end: 3.86,
    low: 3.83,
    high: 3.83,
    multiplicity: 's',
    couplings: [],
    lines: 1,
    integral: 1.2,
    count: 3,
    rounded: 3,
    concentration: null,
    kind: 'sample',
    ...extra,
  }
}

function makeResult(): NmrResult {
  const shift = Array.from({ length: 1001 }, (_, index) => index / 100)
  return {
    shift,
    // A flat spectrum of 1: integrals grow with the width of their range.
    intensity: shift.map(() => 1),
    baseline: shift.map(() => 0),
    nucleus: '1h',
    frequency: 400.13,
    solvent: 'cdcl3',
    reference: 'solvent',
    reference_expected: 7.26,
    reference_found: true,
    offset: -0.025,
    noise: 0.6,
    lines: [],
    signals: [
      signal({ shift: 7.26, start: 7.2, end: 7.3, count: 0.25, rounded: 0, kind: 'solvent' }),
      signal({
        shift: 4.25,
        start: 4.2,
        end: 4.3,
        multiplicity: 'q',
        couplings: [7.1],
        lines: 4,
        integral: 0.1,
        count: 2,
        rounded: 2,
      }),
      signal({ start: 3.8, end: 3.86, integral: 0.06 }),
    ],
    integral_reference: 3.83,
    reference_count: 3,
    auto_count: 3,
    standard_concentration: null,
    max_coupling: 20,
    min_integral: 1,
    data_line: '¹H NMR (400 MHz, CDCl3) δ 4.25 (q, J = 7.1 Hz, 2H), 3.83 (s, 3H).',
  }
}

const LABELS = {
  spectrum: 'Spectrum',
  integrals: 'Integrals',
  xAxis: 'δ (ppm)',
  yAxis: 'Intensity',
  kind: (kind: string) => kind,
}

it('draws the spectrum from high to low shifts with an integral for each signal', () => {
  const result = makeResult()
  const option = buildNmrOption({ result, raw: result.intensity }, LABELS)

  expect(option.xAxis).toMatchObject({ inverse: true })
  expect(option.series).toHaveLength(3)
  expect(option.series.slice(1).every((series) => series.name === 'Integrals')).toBe(true)
  expect(option.series[1]?.endLabel).toMatchObject({ formatter: '2.00' })
  const area = option.series[0]?.markArea as { data: { name?: string }[][] } | undefined
  const marked = area?.data ?? []
  expect(marked).toHaveLength(1)
  expect(marked[0]?.[0]?.name).toBe('solvent')
})

it('integrates a signal from its high end down', () => {
  const result = makeResult()
  const curve = integralCurve(result, signal({ start: 4.2, end: 4.3 }))

  expect(curve[0]).toEqual([4.3, 0])
  expect(curve[curve.length - 1]?.[0]).toBe(4.2)
  expect(curve[curve.length - 1]?.[1]).toBeCloseTo(0.1)
})

it('writes the signals and the spectrum as CSV', () => {
  const result = makeResult()

  const signals = nmrSignalsToCsv(result).split('\n')
  expect(signals[0]).toBe(
    'shift_ppm,start_ppm,end_ppm,multiplicity,couplings_hz,lines,integral,nuclei,rounded,concentration_mM,kind',
  )
  expect(signals[2]).toBe('4.25,4.2,4.3,q,7.10,4,0.1,2,2,,sample')
  expect(nmrSpectrumToCsv(result).split('\n')[1]).toBe('0,1,0')
})
