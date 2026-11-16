import { describe, expect, it } from 'vitest'

import {
  RAMAN_INITIAL_CHOICES,
  RAMAN_INITIAL_VALUES,
  readRamanOptions,
  readRamanTolerance,
} from './ramanOptions'

describe('readRamanOptions', () => {
  it('turns the starting values into the options of the analysis', () => {
    expect(readRamanOptions(RAMAN_INITIAL_VALUES, RAMAN_INITIAL_CHOICES)).toEqual({
      laser_wavelength: 532,
      despike: false,
      despike_threshold: 8,
      smoothing_window: 7,
      baseline_method: 'arpls',
      baseline_smoothness: 6,
      baseline_window: 150,
      min_prominence: 3,
      min_distance: 8,
      peak_shape: 'lorentzian',
    })
  })

  it('passes the chosen methods on', () => {
    const options = readRamanOptions(RAMAN_INITIAL_VALUES, {
      baseline: 'snip',
      despike: true,
      shape: 'none',
    })

    expect(options).toMatchObject({ baseline_method: 'snip', despike: true, peak_shape: 'none' })
  })

  it('rounds the smoothing window to a whole number', () => {
    const values = { ...RAMAN_INITIAL_VALUES, smoothing: '8.6' }

    expect(readRamanOptions(values, RAMAN_INITIAL_CHOICES)?.smoothing_window).toBe(9)
  })

  it('gives nothing when a field is empty or not a number', () => {
    const empty = { ...RAMAN_INITIAL_VALUES, laser: '' }
    const text = { ...RAMAN_INITIAL_VALUES, distance: 'abc' }

    expect(readRamanOptions(empty, RAMAN_INITIAL_CHOICES)).toBeNull()
    expect(readRamanOptions(text, RAMAN_INITIAL_CHOICES)).toBeNull()
  })
})

describe('readRamanTolerance', () => {
  it('reads a positive tolerance', () => {
    expect(readRamanTolerance(RAMAN_INITIAL_VALUES)).toBe(10)
  })

  it('gives nothing for zero, a negative number or text', () => {
    expect(readRamanTolerance({ ...RAMAN_INITIAL_VALUES, tolerance: '0' })).toBeNull()
    expect(readRamanTolerance({ ...RAMAN_INITIAL_VALUES, tolerance: '-3' })).toBeNull()
    expect(readRamanTolerance({ ...RAMAN_INITIAL_VALUES, tolerance: 'x' })).toBeNull()
  })
})
