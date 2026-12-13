import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import {
  checkNmrData,
  guessNmrColumns,
  guessNmrFrequency,
  guessNmrNucleus,
  guessNmrUnit,
} from './nmrData'

function makeDataset(name: string, values: number[], other = 'Intensity'): Dataset {
  return {
    filename: 'spectrum.jdx',
    rows: values.length,
    columns: [
      { name, kind: 'numeric', missing: 0 },
      { name: other, kind: 'numeric', missing: 0 },
    ],
    data: values.map((value, index) => ({ [name]: value, [other]: (index % 9) * 3 })),
  }
}

function range(from: number, to: number, count = 200): number[] {
  return Array.from({ length: count }, (_, index) => from + ((to - from) * index) / (count - 1))
}

it('finds the shift and the spectrum by their names', () => {
  const dataset = makeDataset('Chemical shift (ppm, 400.13 MHz)', range(10, -0.5))

  expect(guessNmrColumns(dataset)).toEqual({
    shift: 'Chemical shift (ppm, 400.13 MHz)',
    intensity: 'Intensity',
  })
})

it('reads the unit, the nucleus and the frequency', () => {
  const proton = makeDataset('Chemical shift (ppm, 400.13 MHz)', range(10, -0.5))
  const carbon = makeDataset('delta', range(220, -5))
  const hertz = makeDataset('x', range(4000, -200))
  const protonColumns = { shift: 'Chemical shift (ppm, 400.13 MHz)', intensity: 'Intensity' }

  expect(guessNmrUnit(proton, protonColumns)).toBe('ppm')
  expect(guessNmrUnit(hertz, { shift: 'x', intensity: 'Intensity' })).toBe('hz')
  expect(guessNmrNucleus(proton, protonColumns, '13c')).toBe('1h')
  expect(guessNmrNucleus(carbon, { shift: 'delta', intensity: 'Intensity' }, '1h')).toBe('13c')
  // Hz, or a range that fits neither, keeps the choice.
  expect(guessNmrNucleus(hertz, { shift: 'x', intensity: 'Intensity' }, '19f')).toBe('19f')
  expect(guessNmrFrequency(protonColumns)).toBe('400.13')
  expect(guessNmrFrequency({ shift: 'ppm', intensity: 'y' })).toBeNull()
})

it('says what is wrong with the data', () => {
  const dataset = makeDataset('ppm', range(10, 0))
  const columns = { shift: 'ppm', intensity: 'Intensity' }

  expect(checkNmrData(dataset, columns)).toEqual([])
  expect(checkNmrData(dataset, { shift: 'ppm', intensity: 'ppm' })).toEqual(['sameColumn'])
  expect(checkNmrData(makeDataset('ppm', range(10, 0, 50)), columns)).toEqual(['points'])
  const repeated = range(10, 0, 150)
  expect(checkNmrData(makeDataset('ppm', [...repeated, repeated[3] ?? 0]), columns)).toContain(
    'duplicates',
  )
})
