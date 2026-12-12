import { describe, expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkFtirData, guessFtirColumns, guessYKind } from './ftirData'

function makeDataset(
  rows: { [name: string]: number }[],
  names = Object.keys(rows[0] ?? {}),
): Dataset {
  return {
    filename: 'ester.csv',
    rows: rows.length,
    columns: names.map((name) => ({ name, kind: 'numeric', missing: 0 })),
    data: rows,
  }
}

// From 4000 down to 400 cm⁻¹ in steps of 2, as instruments write it.
function spectrum(intensity: (index: number) => number, step = 2): Dataset {
  const rows = Array.from({ length: Math.floor(3600 / step) + 1 }, (_, index) => ({
    'Wavenumber (cm-1)': 4000 - step * index,
    '%T': intensity(index),
  }))
  return makeDataset(rows)
}

describe('guessFtirColumns', () => {
  it('finds the wavenumber column by its look, even when it is not first', () => {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      Index: index % 7,
      cm: 4000 - 30 * index,
      T: 90 - (index % 5),
    }))

    expect(guessFtirColumns(makeDataset(rows))).toEqual({ wavenumber: 'cm', intensity: 'T' })
  })

  it('takes the first two number columns when none looks like wavenumbers', () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ a: index % 3, b: index }))

    expect(guessFtirColumns(makeDataset(rows))).toEqual({ wavenumber: 'a', intensity: 'b' })
  })

  it('needs two number columns', () => {
    expect(guessFtirColumns(makeDataset([{ a: 1 }]))).toBeNull()
  })
})

describe('guessYKind', () => {
  it('reads the kind from the column name', () => {
    const data = spectrum(() => 0.5)

    expect(guessYKind({ ...data, data: data.data }, '%T')).toBe('transmittance')
    const absorbance = makeDataset([{ x: 1, Absorbance: 0.4 }])
    expect(guessYKind(absorbance, 'Absorbance')).toBe('absorbance')
    const percent = makeDataset([{ x: 1, 'Transmittance (%)': 85 }])
    expect(guessYKind(percent, 'Transmittance (%)')).toBe('transmittance_percent')
  })

  it('falls back on the values when the name says nothing', () => {
    expect(guessYKind(makeDataset([{ x: 1, y: 92 }]), 'y')).toBe('transmittance_percent')
    expect(guessYKind(makeDataset([{ x: 1, y: 0.8 }]), 'y')).toBe('absorbance')
  })
})

describe('checkFtirData', () => {
  const columns = { wavenumber: 'Wavenumber (cm-1)', intensity: '%T' }

  it('accepts a spectrum written from high to low', () => {
    expect(
      checkFtirData(
        spectrum((index) => 90 - (index % 9)),
        columns,
      ),
    ).toEqual([])
  })

  it('names what is wrong', () => {
    expect(
      checkFtirData(
        spectrum(() => 1),
        { wavenumber: '%T', intensity: '%T' },
      ),
    ).toEqual(['sameColumn'])
    expect(
      checkFtirData(
        spectrum(() => 50),
        columns,
      ),
    ).toEqual(['flat'])
    expect(
      checkFtirData(
        spectrum((index) => index % 4, 40),
        columns,
      ),
    ).toEqual(['coarse'])
    const few = makeDataset(Array.from({ length: 10 }, (_, index) => ({ x: index, y: index })))
    expect(checkFtirData(few, { wavenumber: 'x', intensity: 'y' })).toEqual(['points'])
  })

  it('refuses numbers that are not infrared wavenumbers', () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({ x: 20 + index, y: index % 5 }))

    expect(checkFtirData(makeDataset(rows), { wavenumber: 'x', intensity: 'y' })).toContain('range')
  })

  it('refuses repeated wavenumbers', () => {
    const rows = Array.from({ length: 400 }, (_, index) => ({
      x: 400 + 2 * Math.floor(index / 2),
      y: index % 7,
    }))

    expect(checkFtirData(makeDataset(rows), { wavenumber: 'x', intensity: 'y' })).toContain(
      'duplicates',
    )
  })
})
