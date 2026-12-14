import { expect, it } from 'vitest'

import type { DscResult, TgaResult, ThermalResult } from '../api'
import {
  buildThermalOption,
  formatEnthalpy,
  formatLoss,
  thermalCurveCsv,
  thermalTableCsv,
  valueAt,
  type ThermalLabels,
} from './thermal'

const LABELS: ThermalLabels = {
  mass: 'Mass',
  dtg: 'DTG',
  heatFlow: 'Heat flow',
  baselines: 'Peak baselines',
  peaks: 'Peaks',
  glassTransition: 'Glass transition baselines',
  temperature: 'Temperature (°C)',
  massAxis: 'Mass (%)',
  dtgAxis: 'DTG (%/°C)',
  heatFlowAxis: (endo) => `Heat flow, endo ${endo}`,
}

const TGA: TgaResult = {
  mass: [100, 95, 87.7],
  dtg: [0, 0.5, 0],
  initial_mass_mg: 10,
  residue: 87.7,
  residue_mg: 8.77,
  residue_molar: null,
  t5: 170,
  t10: null,
  t50: null,
  steps: [
    {
      start: 120,
      end: 230,
      onset: 151,
      endset: 199,
      peak: 175,
      rate: 0.5,
      loss: 12.33,
      loss_mg: 1.233,
      molar_loss: 18.02,
      species: ['H2O', '1 NH4'],
    },
  ],
  smoothing: 5,
  min_step: 0.5,
  molar_mass: 146.11,
}

const DSC: DscResult = {
  heat_flow: [0, 0.2, 0, -0.3, 0],
  peaks: [
    {
      kind: 'exo',
      start: 120,
      end: 145,
      onset: 124,
      peak: 132,
      endset: 140,
      height: 0.2,
      enthalpy: -25.06,
      baseline_start: 0,
      baseline_end: 0,
    },
    {
      kind: 'endo',
      start: 230,
      end: 270,
      onset: 240,
      peak: 250,
      endset: 260,
      height: 0.3,
      enthalpy: 40.08,
      baseline_start: 0,
      baseline_end: 0.01,
    },
  ],
  glass_transition: {
    onset: 75,
    midpoint: 78,
    endset: 81,
    delta_cp: 0.3,
    before_slope: 0,
    before_intercept: 0,
    after_slope: 0,
    after_intercept: -0.05,
  },
  melting_enthalpy: 40.08,
  cold_crystallization_enthalpy: -25.06,
  crystallinity: 10.73,
  heating_rate: 10,
  sample_mass: null,
  endo: 'down',
  reference_enthalpy: 140,
  min_enthalpy: 0.5,
}

function result(mode: 'tga' | 'dsc'): ThermalResult {
  return {
    temperature: mode === 'tga' ? [100, 175, 250] : [50, 132, 200, 250, 300],
    mode,
    temperature_unit: 'c',
    tga: mode === 'tga' ? TGA : null,
    dsc: mode === 'dsc' ? DSC : null,
  }
}

it('finds a value between two points', () => {
  expect(valueAt([0, 10], [0, 1], 5)).toBe(0.5)
  expect(valueAt([0, 10], [0, 1], -1)).toBe(0)
  expect(valueAt([0, 10], [0, 1], 20)).toBe(1)
})

it('writes losses and enthalpies with their signs', () => {
  expect(formatLoss(12.33)).toBe('−12.3 %')
  expect(formatLoss(-0.4)).toBe('+0.4 %')
  expect(formatEnthalpy(40.08)).toBe('ΔH 40.1 J/g')
  expect(formatEnthalpy(-25.06)).toBe('ΔH −25.1 J/g')
})

it('draws TGA as the mass with shaded steps and the DTG on a second axis', () => {
  const option = buildThermalOption({ result: result('tga'), raw: [] }, LABELS)
  const [mass, dtg, peaks] = option.series

  expect(option.series.map((series) => series.name)).toEqual(['Mass', 'DTG', 'Peaks'])
  expect(mass?.markArea).toMatchObject({
    data: [[{ name: '−12.3 %', xAxis: 120 }, { xAxis: 230 }]],
  })
  expect(dtg?.yAxisIndex).toBe(1)
  expect(peaks?.data).toEqual([{ name: '175 °C', value: [175, 0.5] }])
  expect((option.yAxis as { name: string }[]).map((axis) => axis.name)).toEqual([
    'Mass (%)',
    'DTG (%/°C)',
  ])
})

it('draws DSC with shaded peaks, their baselines and the glass transition', () => {
  const option = buildThermalOption({ result: result('dsc'), raw: [] }, LABELS)
  const names = option.series.map((series) => series.name)

  expect(names).toEqual([
    'Heat flow',
    'Peak baselines',
    'Peak baselines',
    'Glass transition baselines',
    'Glass transition baselines',
    'Peaks',
  ])
  expect(option.series[0]?.markArea).toMatchObject({
    data: [
      [{ name: 'ΔH −25.1 J/g', xAxis: 120 }, { xAxis: 145 }],
      [{ name: 'ΔH 40.1 J/g', xAxis: 230 }, { xAxis: 270 }],
    ],
  })
  expect(option.series[2]?.data).toEqual([
    [230, 0],
    [270, 0.01],
  ])
  const points = (option.series[5]?.data ?? []) as { name: string; symbolRotate?: number }[]
  expect(points.map((point) => point.name)).toEqual(['132.0 °C', '250.0 °C', 'Tg 78.0 °C'])
  // Exothermic up: the endothermic peak points down and is marked from below.
  expect(points.map((point) => point.symbolRotate)).toEqual([undefined, 0, undefined])
  expect((option.yAxis as { name: string }).name).toBe('Heat flow, endo down')
})

it('writes the curve and the table as CSV', () => {
  expect(thermalCurveCsv(result('tga')).split('\n')).toEqual([
    'temperature_C,mass_percent,dtg_percent_per_C',
    '100,100,0',
    '175,95,0.5',
    '250,87.7,0',
  ])
  expect(thermalTableCsv(result('tga')).split('\n')[1]).toBe(
    '1,120,151,175,199,230,12.33,1.233,18.02,0.5,H2O or 1 NH4',
  )
  expect(thermalCurveCsv(result('dsc')).split('\n')[2]).toBe('132,0.2')
  expect(thermalTableCsv(result('dsc')).split('\n')).toEqual([
    'kind,start_C,onset_C,peak_C,endset_C,end_C,enthalpy_J_g,height_W_g',
    'exo,120,124,132,140,145,-25.06,0.2',
    'endo,230,240,250,260,270,40.08,0.3',
  ])
})
