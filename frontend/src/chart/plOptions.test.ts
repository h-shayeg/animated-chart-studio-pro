import { expect, it } from 'vitest'

import { PL_INITIAL_CHOICES, PL_INITIAL_VALUES, readPlOptions } from './plOptions'

it('turns the typed values into the options of the analysis', () => {
  expect(readPlOptions(PL_INITIAL_VALUES, PL_INITIAL_CHOICES)).toEqual({
    despike: false,
    despike_threshold: 8,
    smoothing_window: 5,
    baseline_method: 'offset',
    baseline_smoothness: 6,
    min_prominence: 5,
    min_distance: 10,
    band_shape: 'gaussian',
    fit_axis: 'energy',
    excitation_wavelength: null,
  })
})

it('reads the excitation wavelength and the choices', () => {
  const options = readPlOptions(
    { ...PL_INITIAL_VALUES, excitation: '325' },
    { despike: true, baseline: 'arpls', shape: 'lorentzian', axis: 'wavelength' },
  )

  expect(options).toMatchObject({
    excitation_wavelength: 325,
    despike: true,
    baseline_method: 'arpls',
    band_shape: 'lorentzian',
    fit_axis: 'wavelength',
  })
})

it('gives nothing for text that is not a number or an empty required field', () => {
  expect(readPlOptions({ ...PL_INITIAL_VALUES, excitation: 'UV' }, PL_INITIAL_CHOICES)).toBeNull()
  expect(readPlOptions({ ...PL_INITIAL_VALUES, distance: '' }, PL_INITIAL_CHOICES)).toBeNull()
})
