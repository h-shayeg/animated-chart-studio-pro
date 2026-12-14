import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkMsData, guessMsColumns } from './msData'

function makeDataset(names: [string, string, string?], rows: number[][]): Dataset {
  const used = names.filter((name): name is string => name !== undefined)
  return {
    filename: 'run.mzML',
    rows: rows.length,
    columns: used.map((name) => ({ name, kind: 'numeric' as const, missing: 0 })),
    data: rows.map((row) => Object.fromEntries(used.map((name, index) => [name, row[index]]))),
  }
}

it('finds m/z and intensity by their names', () => {
  const dataset = makeDataset(['scan', 'Intensity (scan 2 of 3)', 'm/z'], [[1, 10, 195.1]])

  expect(guessMsColumns(dataset)).toEqual({ mz: 'm/z', intensity: 'Intensity (scan 2 of 3)' })
  expect(guessMsColumns(makeDataset(['x', 'y'], [[1, 2]]))).toEqual({ mz: 'x', intensity: 'y' })
})

it('says what is wrong with the data', () => {
  const columns = { mz: 'm/z', intensity: 'Intensity' }

  expect(checkMsData(makeDataset(['m/z', 'Intensity'], [[195.1, 5]]), columns)).toEqual([])
  expect(
    checkMsData(makeDataset(['m/z', 'Intensity'], [[1, 5]]), { mz: 'm/z', intensity: 'm/z' }),
  ).toEqual(['sameColumn'])
  expect(
    checkMsData(
      makeDataset(
        ['m/z', 'Intensity'],
        [
          [195.1, 5],
          [195.1, 6],
        ],
      ),
      columns,
    ),
  ).toEqual(['duplicates'])
  expect(checkMsData(makeDataset(['m/z', 'Intensity'], [[195.1, 0]]), columns)).toEqual(['flat'])
})
