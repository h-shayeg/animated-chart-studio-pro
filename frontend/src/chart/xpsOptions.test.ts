import { expect, it } from 'vitest'

import {
  XPS_INITIAL_CHOICES,
  XPS_INITIAL_VALUES,
  readElements,
  readPositions,
  readXpsOptions,
} from './xpsOptions'

it('turns the typed values into the options of a survey', () => {
  expect(readXpsOptions(XPS_INITIAL_VALUES, XPS_INITIAL_CHOICES)).toEqual({
    energy_axis: 'binding',
    source: 'al',
    mode: 'survey',
    charge_reference: 'auto',
    c1s_measured: null,
    smoothing_window: 5,
    background: 'shirley',
    min_prominence: 2,
    tolerance: 1,
    elements: null,
    ke_exponent: 0.6,
    lorentzian_percent: 30,
    positions: null,
    state_tolerance: 0.5,
  })
})

it('sends the elements only for a survey and the positions only for a region', () => {
  const values = { ...XPS_INITIAL_VALUES, elements: 'ti, O', positions: '284.8 286.3' }

  expect(readXpsOptions(values, XPS_INITIAL_CHOICES)).toMatchObject({
    elements: ['Ti', 'O'],
    positions: null,
  })
  expect(readXpsOptions(values, { ...XPS_INITIAL_CHOICES, mode: 'region' })).toMatchObject({
    elements: null,
    positions: [284.8, 286.3],
  })
})

it('needs the measured C 1s for a manual correction and sends it only then', () => {
  const manual = { ...XPS_INITIAL_CHOICES, charge: 'manual' as const }

  expect(readXpsOptions(XPS_INITIAL_VALUES, manual)).toBeNull()
  expect(readXpsOptions({ ...XPS_INITIAL_VALUES, c1s: '287.1' }, manual)).toMatchObject({
    charge_reference: 'manual',
    c1s_measured: 287.1,
  })
  expect(
    readXpsOptions({ ...XPS_INITIAL_VALUES, c1s: '287.1' }, XPS_INITIAL_CHOICES),
  ).toMatchObject({ c1s_measured: null })
})

it('reads lists written with commas, spaces or Persian commas', () => {
  expect(readElements(' fe،O ;  c ')).toEqual(['Fe', 'O', 'C'])
  expect(readElements('')).toBeNull()
  expect(readElements('Ti, 12')).toBeUndefined()
  expect(readPositions('458.7، 464.4')).toEqual([458.7, 464.4])
  expect(readPositions('   ')).toBeNull()
  expect(readPositions('458.7, x')).toBeUndefined()
})

it('gives nothing for a field that is not valid', () => {
  expect(readXpsOptions({ ...XPS_INITIAL_VALUES, tolerance: 'x' }, XPS_INITIAL_CHOICES)).toBeNull()
  expect(readXpsOptions({ ...XPS_INITIAL_VALUES, elements: 'Tii' }, XPS_INITIAL_CHOICES)).toBeNull()
  expect(readXpsOptions({ ...XPS_INITIAL_VALUES, keExponent: '' }, XPS_INITIAL_CHOICES)).toBeNull()
})
