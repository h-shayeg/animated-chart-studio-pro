import { describe, expect, it } from 'vitest'

import type { Dataset } from '../api'
import { checkUvVisData, guessUvVisColumns, guessUvVisYKind } from './uvvisData'

function makeDataset(rows: { [name: string]: number }[]): Dataset {
  const names = Object.keys(rows[0] ?? {})
  return {
    filename: 'powder.csv',
    rows: rows.length,
    columns: names.map((name) => ({ name, kind: 'numeric', missing: 0 })),
    data: rows,
  }
}

// From 800 down to 250 nm in steps of 1, as many instruments write it.
function spectrum(intensity: (index: number) => number, step = 1): Dataset {
  const rows = Array.from({ length: Math.floor(550 / step) + 1 }, (_, index) => ({
    'Wavelength (nm)': 800 - step * index,
    '%R': intensity(index),
  }))
  return makeDataset(rows)
}

describe('guessUvVisColumns', () => {
  it('finds the wavelength column by its look, even when it is not first', () => {
    const rows = Array.from({ length: 100 }, (_, index) => ({
      Scan: index % 3,
      nm: 200 + 5 * index,
      A: (index % 7) / 10,
    }))

    expect(guessUvVisColumns(makeDataset(rows))).toEqual({ wavelength: 'nm', intensity: 'A' })
  })

  it('takes the first two number columns when none looks like wavelengths', () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ a: index % 3, b: index }))

    expect(guessUvVisColumns(makeDataset(rows))).toEqual({ wavelength: 'a', intensity: 'b' })
  })

  it('needs two number columns', () => {
    expect(guessUvVisColumns(makeDataset([{ a: 1 }]))).toBeNull()
  })
})

describe('guessUvVisYKind', () => {
  it('reads the kind from the column name and the scale from the values', () => {
    expect(guessUvVisYKind(makeDataset([{ x: 1, Absorbance: 0.4 }]), 'Absorbance')).toBe(
      'absorbance',
    )
    expect(guessUvVisYKind(makeDataset([{ x: 1, '%R': 80 }]), '%R')).toBe('reflectance_percent')
    expect(guessUvVisYKind(makeDataset([{ x: 1, Reflectance: 0.8 }]), 'Reflectance')).toBe(
      'reflectance',
    )
    expect(guessUvVisYKind(makeDataset([{ x: 1, '%T': 60 }]), '%T')).toBe('transmittance_percent')
    expect(guessUvVisYKind(makeDataset([{ x: 1, Trans: 0.6 }]), 'Trans')).toBe('transmittance')
  })

  it('falls back on the values when the name says nothing', () => {
    expect(guessUvVisYKind(makeDataset([{ x: 1, y: 85 }]), 'y')).toBe('transmittance_percent')
    expect(guessUvVisYKind(makeDataset([{ x: 1, y: 2.4 }]), 'y')).toBe('absorbance')
  })
})

describe('checkUvVisData', () => {
  const columns = { wavelength: 'Wavelength (nm)', intensity: '%R' }

  it('accepts a spectrum written from long to short wavelengths', () => {
    expect(
      checkUvVisData(
        spectrum((index) => 90 - (index % 9)),
        columns,
      ),
    ).toEqual([])
  })

  it('names what is wrong', () => {
    expect(
      checkUvVisData(
        spectrum(() => 1),
        { wavelength: '%R', intensity: '%R' },
      ),
    ).toEqual(['sameColumn'])
    expect(
      checkUvVisData(
        spectrum(() => 50),
        columns,
      ),
    ).toEqual(['flat'])
    expect(
      checkUvVisData(
        spectrum((index) => index % 4, 12),
        columns,
      ),
    ).toEqual(['coarse'])
    const few = makeDataset(Array.from({ length: 10 }, (_, index) => ({ x: index, y: index })))
    expect(checkUvVisData(few, { wavelength: 'x', intensity: 'y' })).toEqual(['points'])
  })

  it('refuses numbers that are not UV-Vis wavelengths', () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({ x: 20 + index, y: index % 5 }))

    expect(checkUvVisData(makeDataset(rows), { wavelength: 'x', intensity: 'y' })).toContain(
      'range',
    )
  })

  it('refuses repeated wavelengths', () => {
    const rows = Array.from({ length: 400 }, (_, index) => ({
      x: 300 + Math.floor(index / 2),
      y: index % 7,
    }))

    expect(checkUvVisData(makeDataset(rows), { wavelength: 'x', intensity: 'y' })).toContain(
      'duplicates',
    )
  })
})
