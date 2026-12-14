import { expect, it } from 'vitest'

import {
  THERMAL_INITIAL_CHOICES,
  THERMAL_INITIAL_VALUES,
  readThermalOptions,
} from './thermalOptions'

it('reads the defaults, leaving the empty fields out', () => {
  expect(readThermalOptions(THERMAL_INITIAL_VALUES, THERMAL_INITIAL_CHOICES)).toEqual({
    mode: 'tga',
    temperature_unit: 'c',
    mass_unit: 'percent',
    smoothing: 5,
    min_step: 0.5,
    molar_mass: null,
    heat_flow_unit: 'w_g',
    sample_mass: null,
    heating_rate: 10,
    endo: 'down',
    tg_start: null,
    tg_end: null,
    reference_enthalpy: null,
    min_enthalpy: 0.5,
  })
})

it('reads typed values and the choices', () => {
  const options = readThermalOptions(
    { ...THERMAL_INITIAL_VALUES, molarMass: '146.11', tgStart: '60', tgEnd: ' 95 ' },
    { ...THERMAL_INITIAL_CHOICES, mode: 'dsc', endo: 'up', flowUnit: 'mw' },
  )

  expect(options).toMatchObject({
    mode: 'dsc',
    endo: 'up',
    heat_flow_unit: 'mw',
    molar_mass: 146.11,
    tg_start: 60,
    tg_end: 95,
  })
})

it('refuses text that is not a number, and a needed field left empty', () => {
  expect(
    readThermalOptions({ ...THERMAL_INITIAL_VALUES, molarMass: 'abc' }, THERMAL_INITIAL_CHOICES),
  ).toBeNull()
  expect(
    readThermalOptions({ ...THERMAL_INITIAL_VALUES, heatingRate: '' }, THERMAL_INITIAL_CHOICES),
  ).toBeNull()
})
