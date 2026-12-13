import { expect, it } from 'vitest'

import type { EdsElement, EdsResult } from '../api'
import { buildEdsOption, edsElementsToCsv, type EdsLabels } from './eds'

const LABELS: EdsLabels = {
  measured: 'Measured',
  background: 'Background',
  fit: 'Fit',
  peaks: 'Lines',
  artifacts: 'Escape and sum peaks',
  unassigned: 'Not explained',
  energy: 'Energy (keV)',
  counts: 'Counts',
}

const COPPER: EdsElement = {
  symbol: 'Cu',
  family: 'K',
  line: 'Kα1',
  energy: 8.0478,
  counts: 500000,
  error: 900,
  overvoltage: 2.227,
  absorption: 0.9813,
  weight_percent: 41.8,
  atomic_percent: 21.9,
  atomic_error: 0.04,
  detected: true,
  found: true,
  curve: [5, 900, 7],
}

function result(extra: Partial<EdsResult> = {}): EdsResult {
  return {
    energy: [6.3, 8.04, 9],
    counts: [40, 1000, 30],
    smoothed: [40, 1000, 30],
    background: [5, 6, 7],
    fit: [40, 990, 30],
    r_squared: 0.9999,
    peaks: [
      { energy: 8.04, height: 990, fwhm: 0.15, label: 'Cu Kα1', artifact: false },
      { energy: 6.3, height: 30, fwhm: 0.13, label: 'Escape of Cu Kα1', artifact: true },
      { energy: 9, height: 20, fwhm: 0.16, label: null, artifact: false },
    ],
    elements: [COPPER],
    beam_energy: 20,
    resolution: 130,
    takeoff_angle: 35,
    energy_offset: 0,
    energy_gain: 1,
    calibrated: true,
    ...extra,
  }
}

it('draws the spectrum with each element, the fit, the lines and the detector artifacts', () => {
  const option = buildEdsOption({ result: result(), raw: [] }, LABELS)

  expect(option.series.map((item) => item.name)).toEqual([
    'Measured',
    'Background',
    'Cu',
    'Fit',
    'Lines',
    'Escape and sum peaks',
    'Not explained',
  ])
  expect(option.series[4]?.data).toEqual([{ name: 'Cu Kα1', value: [8.04, 1000] }])
  expect(option.xAxis).toMatchObject({ name: 'Energy (keV)' })
})

it('leaves out the fit when no element was found', () => {
  const series = buildEdsOption(
    { result: result({ elements: [], peaks: [] }), raw: [] },
    LABELS,
  ).series

  expect(series.map((item) => item.name)).toEqual(['Measured', 'Background', 'Lines'])
})

it('writes the composition as CSV', () => {
  expect(edsElementsToCsv([COPPER]).split('\n')).toEqual([
    'element,family,line,energy_keV,counts,counts_sd,overvoltage,absorption,weight_percent,atomic_percent,atomic_percent_sd,detected,found',
    'Cu,K,Kα1,8.0478,500000,900,2.227,0.9813,41.8,21.9,0.04,yes,yes',
  ])
})
