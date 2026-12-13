import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkPlData, guessPlColumns } from './plData'

it('checks an emission spectrum like any spectrum on a wavelength axis', () => {
  const dataset: Dataset = {
    filename: 'pl.csv',
    rows: 400,
    columns: [
      { name: 'nm', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 400 }, (_, index) => ({ nm: 350 + index, counts: index % 17 })),
  }

  const columns = guessPlColumns(dataset)

  expect(columns).toEqual({ wavelength: 'nm', intensity: 'counts' })
  expect(checkPlData(dataset, columns!)).toEqual([])
})
