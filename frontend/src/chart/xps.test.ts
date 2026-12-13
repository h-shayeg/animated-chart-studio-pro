import { expect, it } from 'vitest'

import type { XpsComponent, XpsElement, XpsResult } from '../api'
import {
  buildXpsOption,
  elementPosition,
  stateText,
  xpsComponentsToCsv,
  xpsElementsToCsv,
  type XpsLabels,
} from './xps'
import type { XrdSeries } from './xrd'

const LABELS: XpsLabels = {
  measured: 'Measured',
  baseline: 'Baseline',
  background: 'Background',
  fit: 'Fit',
  component: (number) => `Component ${number}`,
  peaks: 'Peaks',
  unassigned: 'Not explained',
  windows: 'Areas integrated',
  bindingEnergy: 'Binding energy (eV)',
  intensity: 'Intensity (counts)',
}

const TITANIUM: XpsElement = {
  symbol: 'Ti',
  line: '2p',
  main: '2p3/2',
  rsf: 7.9107,
  sensitivity: 6.75,
  window: [454.7, 470.6],
  area: 125000,
  atomic_percent: 22.4,
  background: [
    [454.7, 900],
    [470.6, 1400],
  ],
  lines: [{ line: '2p', main: '2p3/2', be: 458.3, observed: 458.71 }],
  found: true,
  overlaps: [],
}

const COMPONENT: XpsComponent = {
  center: 286.27,
  height: 50,
  fwhm: 1.07,
  area: 60,
  area_percent: 20.9,
  states: [
    {
      element: 'C',
      line: '1s',
      label: 'C–O, C–N',
      kind: 'group',
      be: 286,
      low: 285.8,
      high: 286.5,
      delta: 0.27,
    },
    {
      element: 'Ru',
      line: '3d3/2',
      label: 'RuO2',
      kind: 'compound',
      be: 285.7,
      low: 285.7,
      high: 285.7,
      delta: 0.57,
    },
  ],
}

function result(extra: Partial<XpsResult>): XpsResult {
  return {
    mode: 'survey',
    source: 'al',
    photon_energy: 1486.6,
    energy: [450, 458.7, 470],
    intensity: [900, 5000, 1400],
    smoothed: [900, 5000, 1400],
    background: [850, 900, 1300],
    charge_reference: 'auto',
    c1s_position: 287.1,
    shift: -2.3,
    peaks: [
      { position: 458.7, height: 4000, fwhm: 1.7, label: 'Ti 2p3/2' },
      { position: 466.7, height: 300, fwhm: 2, label: null },
    ],
    elements: [TITANIUM],
    ke_exponent: 0.6,
    fit: [],
    components: [],
    bands: [],
    r_squared: null,
    lorentzian_percent: 30,
    region: null,
    ...extra,
  }
}

function named(series: XrdSeries[], name: string): XrdSeries[] {
  return series.filter((item) => item.name === name)
}

it('draws a survey from high to low binding energy with its windows and named peaks', () => {
  const option = buildXpsOption({ result: result({}), raw: [] }, LABELS)

  expect(option.xAxis).toMatchObject({ inverse: true, name: 'Binding energy (eV)' })
  expect(named(option.series, 'Areas integrated')[0]?.data).toEqual([
    [454.7, 900],
    [470.6, 1400],
  ])
  const peaks = named(option.series, 'Peaks')[0]
  expect(peaks?.data).toEqual([{ name: 'Ti 2p3/2', value: [458.7, 5000] }])
  expect(named(option.series, 'Not explained')).toHaveLength(1)
})

it('draws a region with its background, components and envelope', () => {
  const region = result({
    mode: 'region',
    peaks: [],
    elements: [],
    fit: [1000, 5000, 1400],
    components: [[950, 4900, 1350]],
    bands: [{ ...COMPONENT, center: 458.7 }],
  })

  const series = buildXpsOption({ result: region, raw: [] }, LABELS).series

  expect(series.map((item) => item.name)).toEqual([
    'Measured',
    'Background',
    'Component 1',
    'Fit',
    'Peaks',
  ])
})

it('leaves out the fit of a region where nothing was found', () => {
  const series = buildXpsOption({ result: result({ mode: 'region' }), raw: [] }, LABELS).series

  expect(series.map((item) => item.name)).toEqual(['Measured', 'Background'])
})

it('writes the elements and the components as CSV', () => {
  expect(xpsElementsToCsv([{ ...TITANIUM, overlaps: ['O', 'Sb'] }]).split('\n')).toEqual([
    'element,line,position_eV,window_low_eV,window_high_eV,area,rsf,sensitivity,atomic_percent,found,overlaps',
    'Ti,2p3/2,458.71,454.7,470.6,125000,7.9107,6.75,22.4,yes,O Sb',
  ])
  expect(xpsComponentsToCsv([COMPONENT]).split('\n')[1]).toBe(
    '286.27,1.07,50,60,20.9,"C–O, C–N (C 1s, 286.0 eV); RuO2 (Ru 3d3/2, 285.7 eV)"',
  )
})

it('names a state with its line and position, and an element by where it was seen', () => {
  expect(stateText(COMPONENT.states[1]!)).toBe('RuO2 (Ru 3d3/2, 285.7 eV)')
  expect(elementPosition(TITANIUM)).toBe(458.71)
  expect(elementPosition({ ...TITANIUM, lines: [{ ...TITANIUM.lines[0]!, observed: null }] })).toBe(
    458.3,
  )
})
