import { expect, it } from 'vitest'

import type { Dataset } from '../api'
import {
  checkThermalData,
  guessHeatFlowUnit,
  guessMassUnit,
  guessTemperatureUnit,
  guessThermalColumns,
  guessThermalMode,
} from './thermalData'

function dataset(names: string[], rows: number[][]): Dataset {
  return {
    filename: 'run.csv',
    rows: rows.length,
    columns: names.map((name) => ({ name, kind: 'numeric', missing: 0 })),
    data: rows.map((row) => Object.fromEntries(names.map((name, index) => [name, row[index]]))),
  }
}

function ramp(count: number, signal: (index: number) => number): number[][] {
  return Array.from({ length: count }, (_, index) => [index, 30 + index, signal(index)])
}

it('finds the temperature and the mass past a time column', () => {
  const tga = dataset(
    ['Time (min)', 'Temperature (°C)', 'Weight (mg)'],
    ramp(30, () => 10),
  )

  expect(guessThermalColumns(tga)).toEqual({
    temperature: 'Temperature (°C)',
    intensity: 'Weight (mg)',
  })
})

it('finds a heat flow column', () => {
  const dsc = dataset(
    ['Ts', 'Temp', 'Heat Flow (W/g)'],
    ramp(30, () => 0.1),
  )

  expect(guessThermalColumns(dsc)).toEqual({ temperature: 'Temp', intensity: 'Heat Flow (W/g)' })
})

it('takes the first two numeric columns when the names say nothing', () => {
  expect(guessThermalColumns(dataset(['a', 'b'], [[1, 2]]))).toEqual({
    temperature: 'a',
    intensity: 'b',
  })
  expect(guessThermalColumns(dataset(['a'], [[1]]))).toBeNull()
})

it('tells TGA from DSC by the name of the signal', () => {
  expect(guessThermalMode({ temperature: 'T', intensity: 'Heat Flow (mW)' }, 'tga')).toBe('dsc')
  expect(guessThermalMode({ temperature: 'T', intensity: 'DSC /(mW/mg)' }, 'tga')).toBe('dsc')
  expect(guessThermalMode({ temperature: 'T', intensity: 'Mass (%)' }, 'dsc')).toBe('tga')
  expect(guessThermalMode({ temperature: 'T', intensity: 'TG' }, 'dsc')).toBe('tga')
  expect(guessThermalMode({ temperature: 'T', intensity: 'signal' }, 'dsc')).toBe('dsc')
})

it('reads the units from the names, or the mass from where it starts', () => {
  expect(guessTemperatureUnit({ temperature: 'Temperature (K)', intensity: 'm' })).toBe('k')
  expect(guessTemperatureUnit({ temperature: 'Temperature (°C)', intensity: 'm' })).toBe('c')
  expect(guessHeatFlowUnit({ temperature: 'T', intensity: 'Heat Flow (W/g)' })).toBe('w_g')
  expect(guessHeatFlowUnit({ temperature: 'T', intensity: 'DSC (mW/mg)' })).toBe('mw_mg')
  expect(guessHeatFlowUnit({ temperature: 'T', intensity: 'Heat flow (mW)' })).toBe('mw')
  const percent = dataset(
    ['t', 'T', 'w'],
    ramp(30, () => 99.8),
  )
  const milligrams = dataset(
    ['t', 'T', 'w'],
    ramp(30, () => 12.5),
  )
  const columns = { temperature: 'T', intensity: 'w' }
  expect(guessMassUnit(percent, columns)).toBe('percent')
  expect(guessMassUnit(milligrams, columns)).toBe('mg')
  expect(guessMassUnit(milligrams, { temperature: 'T', intensity: 'Weight (%)' })).toBe('percent')
})

it('says what is wrong with the data', () => {
  const good = dataset(
    ['t', 'T', 'w'],
    ramp(30, (index) => 10 - index * 0.1),
  )
  const columns = { temperature: 'T', intensity: 'w' }

  expect(checkThermalData(good, columns)).toEqual([])
  expect(checkThermalData(good, { temperature: 'T', intensity: 'T' })).toEqual(['sameColumn'])
  expect(
    checkThermalData(
      dataset(
        ['t', 'T', 'w'],
        ramp(10, () => 1),
      ),
      columns,
    ),
  ).toEqual(['points'])
  expect(
    checkThermalData(
      dataset(
        ['t', 'T', 'w'],
        ramp(30, () => 1),
      ),
      columns,
    ),
  ).toEqual(['flat'])
})
