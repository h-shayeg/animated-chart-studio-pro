import { expect, it } from 'vitest'

import { FTIR_INITIAL_CHOICES, FTIR_INITIAL_VALUES, readFtirOptions } from './ftirOptions'

it('turns the typed values into the options of the analysis', () => {
  expect(readFtirOptions(FTIR_INITIAL_VALUES, FTIR_INITIAL_CHOICES)).toEqual({
    y_kind: 'transmittance_percent',
    smoothing_window: 9,
    baseline_method: 'rubberband',
    baseline_smoothness: 7,
    min_prominence: 3,
    min_distance: 10,
    tolerance: 10,
  })
})

it('rounds the smoothing window and keeps the choices', () => {
  const options = readFtirOptions(
    { ...FTIR_INITIAL_VALUES, smoothing: '10.6' },
    { yKind: 'absorbance', baseline: 'arpls' },
  )

  expect(options).toMatchObject({
    smoothing_window: 11,
    y_kind: 'absorbance',
    baseline_method: 'arpls',
  })
})

it('gives nothing when a field is empty or not a number', () => {
  expect(
    readFtirOptions({ ...FTIR_INITIAL_VALUES, tolerance: '' }, FTIR_INITIAL_CHOICES),
  ).toBeNull()
  expect(
    readFtirOptions({ ...FTIR_INITIAL_VALUES, distance: 'ten' }, FTIR_INITIAL_CHOICES),
  ).toBeNull()
})
