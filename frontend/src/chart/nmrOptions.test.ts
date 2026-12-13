import { expect, it } from 'vitest'

import { NMR_INITIAL_CHOICES, NMR_INITIAL_VALUES, readNmrOptions } from './nmrOptions'

it('reads the typed fields and the choices', () => {
  expect(readNmrOptions(NMR_INITIAL_VALUES, NMR_INITIAL_CHOICES)).toEqual({
    nucleus: '1h',
    shift_unit: 'ppm',
    frequency: 400,
    solvent: 'none',
    reference: 'solvent',
    baseline: 'auto',
    max_coupling: 20,
    min_integral: 1,
    integral_reference: null,
    reference_count: 1,
    standard_concentration: null,
  })
})

it('sends a typed reference and standard', () => {
  const options = readNmrOptions(
    {
      ...NMR_INITIAL_VALUES,
      integralReference: '2.71',
      referenceCount: '6',
      standardConcentration: '1',
    },
    { ...NMR_INITIAL_CHOICES, solvent: 'd2o' },
  )

  expect(options).toMatchObject({
    solvent: 'd2o',
    integral_reference: 2.71,
    reference_count: 6,
    standard_concentration: 1,
  })
})

it('refuses a field that is not a number', () => {
  expect(readNmrOptions({ ...NMR_INITIAL_VALUES, frequency: '' }, NMR_INITIAL_CHOICES)).toBeNull()
  expect(
    readNmrOptions({ ...NMR_INITIAL_VALUES, integralReference: 'x' }, NMR_INITIAL_CHOICES),
  ).toBeNull()
})
