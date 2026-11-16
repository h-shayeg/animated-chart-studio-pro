import { describe, expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkRamanData, guessRamanColumns } from './ramanData'

function spectrum(rows: number, step = 1, start = 100): Dataset {
  return {
    filename: 'anatase.csv',
    rows,
    columns: [
      { name: 'index', kind: 'numeric', missing: 0 },
      { name: 'shift', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: rows }, (_, index) => ({
      index,
      shift: start + index * step,
      counts: 500 + (index % 9) * 20,
    })),
  }
}

const columns = { shift: 'shift', intensity: 'counts' }

describe('guessRamanColumns', () => {
  it('skips a row-number column and takes the shift column and the intensity after it', () => {
    expect(guessRamanColumns(spectrum(200))).toEqual(columns)
  })

  it('finds a shift column written from high to low', () => {
    const dataset = spectrum(200)
    dataset.data = dataset.data.map((row, index) => ({ ...row, shift: 3000 - index * 2 }))

    expect(guessRamanColumns(dataset)).toEqual(columns)
  })

  it('takes a shift column that starts at zero, as long as it is not a row count', () => {
    expect(guessRamanColumns(spectrum(200, 2, 0))).toEqual(columns)
  })

  it('gives nothing when there are fewer than two number columns', () => {
    const dataset: Dataset = {
      filename: 'a.csv',
      rows: 1,
      columns: [
        { name: 'name', kind: 'text', missing: 0 },
        { name: 'value', kind: 'numeric', missing: 0 },
      ],
      data: [{ name: 'a', value: 1 }],
    }

    expect(guessRamanColumns(dataset)).toBeNull()
  })
})

describe('checkRamanData', () => {
  it('accepts a normal spectrum', () => {
    expect(checkRamanData(spectrum(200), columns)).toEqual([])
  })

  it('accepts a spectrum written from high to low, because the points are sorted first', () => {
    const dataset = spectrum(200)
    dataset.data = [...dataset.data].reverse()

    expect(checkRamanData(dataset, columns)).toEqual([])
  })

  it('rejects the same column twice', () => {
    expect(checkRamanData(spectrum(200), { shift: 'shift', intensity: 'shift' })).toEqual([
      'sameColumn',
    ])
  })

  it('asks for more points', () => {
    expect(checkRamanData(spectrum(10), columns)).toEqual(['points'])
  })

  it('rejects a shift outside the range of Raman shifts or one that is too narrow', () => {
    expect(checkRamanData(spectrum(200, 1, 9950), columns)).toContain('range')
    expect(checkRamanData(spectrum(60, 1), columns)).toContain('range')
  })

  it('rejects a repeated shift', () => {
    expect(checkRamanData(spectrum(200, 0), columns)).toContain('duplicates')
  })

  it('rejects a step that is too coarse', () => {
    expect(checkRamanData(spectrum(200, 20), columns)).toContain('coarse')
  })

  it('rejects an intensity that never changes', () => {
    const dataset = spectrum(200)
    dataset.data = dataset.data.map((row) => ({ ...row, counts: 5 }))

    expect(checkRamanData(dataset, columns)).toContain('flat')
  })
})
