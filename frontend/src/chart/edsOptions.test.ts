import { expect, it } from 'vitest'

import { EDS_INITIAL_CHOICES, EDS_INITIAL_VALUES, readEdsOptions } from './edsOptions'

it('turns the typed values into the options of the analysis', () => {
  expect(readEdsOptions(EDS_INITIAL_VALUES, EDS_INITIAL_CHOICES)).toEqual({
    energy_unit: 'kev',
    beam_energy: 15,
    resolution: 130,
    takeoff_angle: 35,
    smoothing_window: 5,
    min_prominence: 1,
    tolerance: 30,
    elements: null,
    calibrate: true,
  })
})

it('sends the typed elements, the unit and whether to calibrate', () => {
  expect(
    readEdsOptions(
      { ...EDS_INITIAL_VALUES, elements: 'cu zn,o', beam: '20' },
      { unit: 'ev', calibration: 'keep' },
    ),
  ).toMatchObject({
    elements: ['Cu', 'Zn', 'O'],
    beam_energy: 20,
    energy_unit: 'ev',
    calibrate: false,
  })
})

it('gives nothing for a field that is not valid', () => {
  expect(readEdsOptions({ ...EDS_INITIAL_VALUES, beam: '' }, EDS_INITIAL_CHOICES)).toBeNull()
  expect(readEdsOptions({ ...EDS_INITIAL_VALUES, resolution: 'x' }, EDS_INITIAL_CHOICES)).toBeNull()
  expect(
    readEdsOptions({ ...EDS_INITIAL_VALUES, elements: 'Cu, 7' }, EDS_INITIAL_CHOICES),
  ).toBeNull()
})
