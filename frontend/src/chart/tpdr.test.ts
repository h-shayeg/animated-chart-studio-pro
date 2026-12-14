import { expect, it } from 'vitest'

import type { TpdrResult } from '../api'
import { buildTpdrOption, tpdrCurveCsv, tpdrPeaksCsv, type TpdrLabels } from './tpdr'

const LABELS: TpdrLabels = {
  corrected: 'Corrected',
  fit: 'Sum',
  component: (index) => `Component ${index}`,
  peaks: 'Tops',
  signal: 'Signal',
  baseline: 'Baseline',
  range: 'Range',
  temperature: 'Temperature (°C)',
  signalAxis: 'Signal',
}

const RESULT: TpdrResult = {
  temperature: [50, 200, 250, 400],
  signal: [2, 2.6, 2.7, 2.3],
  baseline: [2, 2.1, 2.2, 2.3],
  mode: 'tpd',
  temperature_unit: 'c',
  range_start: 200,
  range_end: 250,
  range_temperature: [200, 250],
  corrected: [0.5, 0.5],
  peaks: [
    {
      position: 210,
      fwhm: 30,
      height: 0.47,
      area: 15,
      area_time: 90,
      share: 37.5,
      amount: 90,
      amount_per_gram: 1800,
      activation_energy: 138.1,
    },
    {
      position: 255,
      fwhm: 40,
      height: 0.59,
      area: 25,
      area_time: 150,
      share: 62.5,
      amount: null,
      amount_per_gram: null,
      activation_energy: null,
    },
  ],
  components: [
    [0.4, 0.1],
    [0.1, 0.4],
  ],
  fit: [0.5, 0.5],
  r_squared: 0.999,
  total_area: 40,
  total_area_time: 240,
  total_amount: 240,
  total_per_gram: 4800,
  shape: 'gaussian',
  heating_rate: 10,
  calibration: 1,
  sample_mass: 50,
  prefactor: 1e13,
}

it('draws the components, their sum and their tops', () => {
  const option = buildTpdrOption({ result: RESULT, raw: [] }, 'fit', LABELS)

  expect(option.series.map((series) => series.name)).toEqual([
    'Corrected',
    'Component 1',
    'Component 2',
    'Sum',
    'Tops',
  ])
  expect(option.series[1]?.areaStyle).toMatchObject({ opacity: 0.12 })
  expect(option.series[4]?.data).toEqual([
    { name: '210 °C', value: [210, 0.47] },
    { name: '255 °C', value: [255, 0.59] },
  ])
})

it('draws the signal with its baseline and the range analysed', () => {
  const option = buildTpdrOption({ result: RESULT, raw: [] }, 'raw', LABELS)

  expect(option.series.map((series) => series.name)).toEqual(['Signal', 'Baseline'])
  expect(option.series[0]?.markArea).toMatchObject({
    data: [[{ name: 'Range', xAxis: 200 }, { xAxis: 250 }]],
  })
})

it('leaves out the sum and the tops when nothing was fitted', () => {
  const empty = { ...RESULT, peaks: [], components: [], fit: null, r_squared: null }

  const option = buildTpdrOption({ result: empty, raw: [] }, 'fit', LABELS)

  expect(option.series.map((series) => series.name)).toEqual(['Corrected'])
  expect(tpdrCurveCsv(empty, 'fit').split('\n')[0]).toBe('temperature_C,corrected')
})

it('writes each view and the components as CSV', () => {
  expect(tpdrCurveCsv(RESULT, 'fit').split('\n')).toEqual([
    'temperature_C,corrected,fit,component_1,component_2',
    '200,0.5,0.5,0.4,0.1',
    '250,0.5,0.5,0.1,0.4',
  ])
  expect(tpdrCurveCsv(RESULT, 'raw').split('\n')[2]).toBe('200,2.6,2.1')
  expect(tpdrPeaksCsv(RESULT).split('\n').slice(1)).toEqual([
    '1,210,30,0.47,15,90,37.5,90,1800,138.1',
    '2,255,40,0.59,25,150,62.5,,,',
  ])
})
