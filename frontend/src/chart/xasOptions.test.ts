import { expect, it } from 'vitest'

import { XAS_INITIAL_CHOICES, XAS_INITIAL_VALUES, readXasOptions } from './xasOptions'

it('turns the typed values into the options of the analysis', () => {
  expect(readXasOptions(XAS_INITIAL_VALUES, XAS_INITIAL_CHOICES)).toEqual({
    energy_unit: 'ev',
    e0: null,
    pre1: -150,
    pre2: -30,
    norm1: 100,
    norm2: null,
    normalization_order: null,
    rbkg: 1,
    kweight: 2,
    kmin: 2,
    kmax: null,
    dk: 1,
  })
})

it('sends E0, the ranges, the order and the weight when given', () => {
  expect(
    readXasOptions(
      { ...XAS_INITIAL_VALUES, e0: '8979.5', norm2: '600', kmax: '12' },
      { unit: 'kev', kweight: '3', order: '1' },
    ),
  ).toMatchObject({
    e0: 8979.5,
    norm2: 600,
    kmax: 12,
    energy_unit: 'kev',
    kweight: 3,
    normalization_order: 1,
  })
})

it('gives nothing for a field that is not valid', () => {
  expect(readXasOptions({ ...XAS_INITIAL_VALUES, rbkg: '' }, XAS_INITIAL_CHOICES)).toBeNull()
  expect(readXasOptions({ ...XAS_INITIAL_VALUES, e0: 'edge' }, XAS_INITIAL_CHOICES)).toBeNull()
})
