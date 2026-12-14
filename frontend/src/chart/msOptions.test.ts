import { expect, it } from 'vitest'

import { MS_INITIAL_CHOICES, MS_INITIAL_VALUES, readMsOptions } from './msOptions'

it('reads the typed fields and the choices', () => {
  expect(readMsOptions(MS_INITIAL_VALUES, MS_INITIAL_CHOICES)).toEqual({
    polarity: 'positive',
    mode: 'auto',
    tolerance: 10,
    tolerance_unit: 'ppm',
    min_intensity: 1,
    max_charge: 3,
    formula: null,
  })
  expect(
    readMsOptions(
      { ...MS_INITIAL_VALUES, formula: ' C8H10N4O2 ', tolerance: '0.4' },
      { polarity: 'negative', mode: 'centroid', unit: 'da' },
    ),
  ).toMatchObject({ formula: 'C8H10N4O2', tolerance: 0.4, tolerance_unit: 'da' })
})

it('refuses a field that is not a number, or a charge that is not whole', () => {
  expect(readMsOptions({ ...MS_INITIAL_VALUES, tolerance: '' }, MS_INITIAL_CHOICES)).toBeNull()
  expect(readMsOptions({ ...MS_INITIAL_VALUES, maxCharge: '2.5' }, MS_INITIAL_CHOICES)).toBeNull()
})
