import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkXasData, guessXasColumns, guessXasUnit } from './xasData'

function spectrum(
  energyName: string,
  start: number,
  step: number,
  points: number,
  muName = 'mu',
): Dataset {
  return {
    filename: 'xas.csv',
    rows: points,
    columns: [
      { name: 'i0', kind: 'numeric', missing: 0 },
      { name: energyName, kind: 'numeric', missing: 0 },
      { name: 'it', kind: 'numeric', missing: 0 },
      { name: muName, kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: points }, (_, index) => ({
      i0: 1000 + (index % 3),
      [energyName]: start + index * step,
      it: 500,
      [muName]: index < points / 2 ? 0.2 : 1.2,
    })),
  }
}

it('finds the energy column and the mu column by their names', () => {
  const dataset = spectrum('energy', 8800, 2, 300)

  const columns = guessXasColumns(dataset)

  expect(columns).toEqual({ energy: 'energy', intensity: 'mu' })
  expect(guessXasUnit(dataset, columns!)).toBe('ev')
  expect(checkXasData(dataset, columns!)).toEqual([])
})

it('reads keV from the name or from the size of the energies', () => {
  const named = spectrum('Energy (keV)', 8.8, 0.002, 300)
  const plain = spectrum('E', 8.8, 0.002, 300, 'xmu')

  expect(guessXasUnit(named, guessXasColumns(named)!)).toBe('kev')
  expect(guessXasColumns(plain)).toEqual({ energy: 'E', intensity: 'xmu' })
  expect(guessXasUnit(plain, guessXasColumns(plain)!)).toBe('kev')
  expect(checkXasData(plain, guessXasColumns(plain)!)).toEqual([])
})

it('names what is wrong with the data', () => {
  const columns = { energy: 'energy', intensity: 'mu' }

  expect(checkXasData(spectrum('energy', 8800, 0.01, 300), columns)).toEqual(['range'])
  expect(checkXasData(spectrum('energy', 8800, 2, 10), columns)).toEqual(['points'])
  expect(checkXasData(spectrum('energy', 8800, 2, 300), { energy: 'mu', intensity: 'mu' })).toEqual(
    ['sameColumn'],
  )
  const flat = spectrum('energy', 8800, 2, 300)
  flat.data.forEach((row) => (row.mu = 1))
  expect(checkXasData(flat, columns)).toEqual(['flat'])
  const twice = spectrum('energy', 8800, 2, 300)
  twice.data[1] = { ...twice.data[0] }
  expect(checkXasData(twice, columns)).toEqual(['duplicates'])
})
