import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import { guessTpdrColumns, guessTpdrMode } from './tpdrData'

it('finds the temperature and the TCD signal past a time column', () => {
  const dataset: Dataset = {
    filename: 'h2-tpr.csv',
    rows: 1,
    columns: ['Time (min)', 'Temperature (°C)', 'TCD Signal (mV)'].map((name) => ({
      name,
      kind: 'numeric',
      missing: 0,
    })),
    data: [{ 'Time (min)': 0, 'Temperature (°C)': 50, 'TCD Signal (mV)': 2 }],
  }

  expect(guessTpdrColumns(dataset)).toEqual({
    temperature: 'Temperature (°C)',
    intensity: 'TCD Signal (mV)',
  })
})

it('tells TPD from TPR by the name of the file', () => {
  expect(guessTpdrMode('NH3-TPD zeolite.csv', 'tpr')).toBe('tpd')
  expect(guessTpdrMode('h2_tpr_cu.txt', 'tpd')).toBe('tpr')
  expect(guessTpdrMode('run 12.csv', 'tpd')).toBe('tpd')
})
