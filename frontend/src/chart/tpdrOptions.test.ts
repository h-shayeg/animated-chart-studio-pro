import { expect, it } from 'vitest'

import {
  TPDR_INITIAL_CHOICES,
  TPDR_INITIAL_VALUES,
  readPositions,
  readTpdrOptions,
} from './tpdrOptions'

it('reads the defaults, leaving the empty fields out', () => {
  expect(readTpdrOptions(TPDR_INITIAL_VALUES, TPDR_INITIAL_CHOICES)).toEqual({
    mode: 'tpr',
    temperature_unit: 'c',
    heating_rate: 10,
    range_start: null,
    range_end: null,
    baseline: 'linear',
    invert: false,
    smoothing: 5,
    min_prominence: 3,
    shoulders: true,
    positions: null,
    shape: 'gaussian',
    calibration: null,
    sample_mass: null,
    prefactor: 1e13,
  })
})

it('reads typed values and the choices', () => {
  const options = readTpdrOptions(
    {
      ...TPDR_INITIAL_VALUES,
      rangeStart: '100',
      rangeEnd: ' 700 ',
      positions: '210, 255',
      calibration: '1.2',
      sampleMass: '50',
    },
    { ...TPDR_INITIAL_CHOICES, mode: 'tpd', invert: 'yes', shoulders: 'no', shape: 'lorentzian' },
  )

  expect(options).toMatchObject({
    mode: 'tpd',
    invert: true,
    shoulders: false,
    shape: 'lorentzian',
    range_start: 100,
    range_end: 700,
    positions: [210, 255],
    calibration: 1.2,
    sample_mass: 50,
  })
})

it('reads positions apart by commas or spaces, and no more than twelve', () => {
  expect(readPositions('')).toBeNull()
  expect(readPositions(' 210  255,520;600،700 ')).toEqual([210, 255, 520, 600, 700])
  expect(readPositions('1 2 3 4 5 6 7 8 9 10 11 12 13')).toEqual([Number.NaN])
})

it('refuses text that is not a number, and a needed field left empty', () => {
  expect(
    readTpdrOptions({ ...TPDR_INITIAL_VALUES, positions: '210, abc' }, TPDR_INITIAL_CHOICES),
  ).toBeNull()
  expect(
    readTpdrOptions({ ...TPDR_INITIAL_VALUES, heatingRate: '' }, TPDR_INITIAL_CHOICES),
  ).toBeNull()
})
