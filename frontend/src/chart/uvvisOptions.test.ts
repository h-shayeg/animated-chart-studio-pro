import { expect, it } from 'vitest'

import {
  UVVIS_INITIAL_CHOICES,
  UVVIS_INITIAL_VALUES,
  isReflectance,
  readUvVisOptions,
} from './uvvisOptions'

it('turns the typed values into the options of the analysis', () => {
  expect(readUvVisOptions(UVVIS_INITIAL_VALUES, UVVIS_INITIAL_CHOICES)).toEqual({
    y_kind: 'absorbance',
    smoothing_window: 7,
    min_prominence: 5,
    min_distance: 10,
    transition: 'direct',
    fit_low: null,
    fit_high: null,
    epsilon: null,
    path_length: 1,
    concentration_wavelength: null,
  })
})

it('reads the fit range, the coefficient and the choices', () => {
  const options = readUvVisOptions(
    {
      ...UVVIS_INITIAL_VALUES,
      fitLow: '3.25',
      fitHigh: '3.4',
      epsilon: '74000',
      pathLength: '0.5',
      concentrationWavelength: '664',
    },
    { yKind: 'reflectance_percent', transition: 'indirect' },
  )

  expect(options).toMatchObject({
    fit_low: 3.25,
    fit_high: 3.4,
    epsilon: 74000,
    path_length: 0.5,
    concentration_wavelength: 664,
    y_kind: 'reflectance_percent',
    transition: 'indirect',
  })
})

it('gives nothing for text that is not a number, an empty required field or half a range', () => {
  const choices = UVVIS_INITIAL_CHOICES
  expect(readUvVisOptions({ ...UVVIS_INITIAL_VALUES, epsilon: 'lots' }, choices)).toBeNull()
  expect(readUvVisOptions({ ...UVVIS_INITIAL_VALUES, pathLength: '' }, choices)).toBeNull()
  expect(readUvVisOptions({ ...UVVIS_INITIAL_VALUES, fitLow: '3.2' }, choices)).toBeNull()
})

it('knows which kinds are reflectance', () => {
  expect(isReflectance('reflectance')).toBe(true)
  expect(isReflectance('reflectance_percent')).toBe(true)
  expect(isReflectance('transmittance')).toBe(false)
})
