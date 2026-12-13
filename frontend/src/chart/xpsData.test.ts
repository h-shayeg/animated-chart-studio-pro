import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkXpsData, guessXpsColumns, guessXpsScan } from './xpsData'

function spectrum(name: string, start: number, step: number, points: number): Dataset {
  return {
    filename: 'xps.csv',
    rows: points,
    columns: [
      { name: 'scan', kind: 'numeric', missing: 0 },
      { name, kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: points }, (_, index) => ({
      scan: 1,
      [name]: start - index * step,
      counts: 1000 + (index % 13),
    })),
  }
}

it('finds the energy column and the counts after it', () => {
  const dataset = spectrum('Binding Energy (eV)', 1350, 0.5, 2701)

  const columns = guessXpsColumns(dataset)

  expect(columns).toEqual({ energy: 'Binding Energy (eV)', intensity: 'counts' })
  expect(checkXpsData(dataset, columns!)).toEqual([])
  expect(guessXpsScan(dataset, columns!)).toEqual({ axis: 'binding', mode: 'survey' })
})

it('reads a narrow kinetic-energy scan as a region on the kinetic axis', () => {
  const dataset = spectrum('Kinetic Energy', 1210, 0.1, 160)

  expect(guessXpsScan(dataset, guessXpsColumns(dataset)!)).toEqual({
    axis: 'kinetic',
    mode: 'region',
  })
})

it('names what is wrong with the data', () => {
  const coarse = spectrum('be', 1350, 5, 200)
  const narrow = spectrum('be', 285, 0.1, 30)
  const columns = { energy: 'be', intensity: 'counts' }

  expect(checkXpsData(coarse, columns)).toEqual(['coarse'])
  expect(checkXpsData(narrow, columns)).toEqual(['range'])
  expect(checkXpsData(narrow, { energy: 'be', intensity: 'be' })).toEqual(['sameColumn'])
  expect(checkXpsData(spectrum('be', 285, 0.1, 10), columns)).toEqual(['points'])
  const flat = spectrum('be', 300, 0.1, 100)
  flat.data.forEach((row) => (row.counts = 5))
  expect(checkXpsData(flat, columns)).toEqual(['flat'])
  const twice = spectrum('be', 300, 0.1, 100)
  twice.data[1] = { ...twice.data[0] }
  expect(checkXpsData(twice, columns)).toEqual(['duplicates'])
})
