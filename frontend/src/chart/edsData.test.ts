import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkEdsData, guessEdsColumns, guessEdsUnit } from './edsData'

function spectrum(name: string, step: number, points: number): Dataset {
  return {
    filename: 'eds.msa',
    rows: points,
    columns: [
      { name: 'channel', kind: 'numeric', missing: 0 },
      { name, kind: 'numeric', missing: 0 },
      { name: 'Counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: points }, (_, index) => ({
      channel: index % 7,
      [name]: index * step,
      Counts: 100 + (index % 11),
    })),
  }
}

it('finds the energy column and the counts after it', () => {
  const dataset = spectrum('Energy (keV)', 0.01, 2048)

  const columns = guessEdsColumns(dataset)

  expect(columns).toEqual({ energy: 'Energy (keV)', intensity: 'Counts' })
  expect(guessEdsUnit(dataset, columns!)).toBe('kev')
  expect(checkEdsData(dataset, columns!)).toEqual([])
})

it('reads eV from the column name or from the size of the energies', () => {
  const named = spectrum('Energy (eV)', 10, 2048)
  const plain = spectrum('E', 10, 2048)

  expect(guessEdsUnit(named, guessEdsColumns(named)!)).toBe('ev')
  expect(guessEdsUnit(plain, guessEdsColumns(plain)!)).toBe('ev')
  expect(checkEdsData(plain, guessEdsColumns(plain)!)).toEqual([])
})

it('names what is wrong with the data', () => {
  const columns = { energy: 'E', intensity: 'Counts' }

  expect(checkEdsData(spectrum('E', 0.2, 200), columns)).toEqual(['coarse'])
  expect(checkEdsData(spectrum('E', 0.001, 200), columns)).toEqual(['range'])
  expect(checkEdsData(spectrum('E', 0.01, 20), columns)).toEqual(['points'])
  expect(checkEdsData(spectrum('E', 0.01, 200), { energy: 'E', intensity: 'E' })).toEqual([
    'sameColumn',
  ])
  const flat = spectrum('E', 0.01, 200)
  flat.data.forEach((row) => (row.Counts = 3))
  expect(checkEdsData(flat, columns)).toEqual(['flat'])
  const twice = spectrum('E', 0.01, 200)
  twice.data[1] = { ...twice.data[0] }
  expect(checkEdsData(twice, columns)).toEqual(['duplicates'])
})
