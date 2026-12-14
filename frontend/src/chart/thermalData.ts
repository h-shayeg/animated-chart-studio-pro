import type { Dataset, DscHeatFlowUnit, TemperatureUnit, TgaMassUnit, ThermalMode } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 20

export type ThermalProblem = 'sameColumn' | 'points' | 'flat'

export interface ThermalColumns {
  temperature: string
  // The mass or heat flow, named as the shared workspace names every tool's signal.
  intensity: string
}

const HEAT = /heat|flow|dsc|\bm?w\s*\/|\bmw\b/i
const MASS = /weight|mass|\btg\b|\bmg\b|%/i

function numericNames(dataset: Dataset): string[] {
  return dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name)
}

function first(dataset: Dataset, name: string): number | undefined {
  for (const row of dataset.data) {
    const value = row[name]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return undefined
}

// The temperature column by its name, else the first; the signal by its name (mass or heat flow),
// else the next one. Time columns are passed over.
export function guessThermalColumns(dataset: Dataset): ThermalColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const temperature = names.find((name) => /temp|°\s*c|\(\s*k\s*\)/i.test(name)) ?? names[0]
  if (temperature === undefined) return null
  const others = names.filter((name) => name !== temperature && !/time|\bmin\b|\bs\)/i.test(name))
  const intensity =
    others.find((name) => HEAT.test(name) || MASS.test(name)) ??
    others[0] ??
    names.find((name) => name !== temperature)
  if (intensity === undefined) return null
  return { temperature, intensity }
}

export function guessThermalMode(columns: ThermalColumns, current: ThermalMode): ThermalMode {
  if (HEAT.test(columns.intensity)) return 'dsc'
  if (MASS.test(columns.intensity)) return 'tga'
  return current
}

export function guessTemperatureUnit(columns: ThermalColumns): TemperatureUnit {
  return /\(\s*k\s*\)|kelvin/i.test(columns.temperature) ? 'k' : 'c'
}

// mg when the column says so, % when it says so or the curve starts near 100.
export function guessMassUnit(dataset: Dataset, columns: ThermalColumns): TgaMassUnit {
  if (/\bmg\b/i.test(columns.intensity)) return 'mg'
  if (/%/.test(columns.intensity)) return 'percent'
  const start = first(dataset, columns.intensity)
  return start !== undefined && start > 80 && start < 120 ? 'percent' : 'mg'
}

export function guessHeatFlowUnit(columns: ThermalColumns): DscHeatFlowUnit {
  if (/mw\s*\/\s*mg/i.test(columns.intensity)) return 'mw_mg'
  if (/w\s*\/\s*g/i.test(columns.intensity)) return 'w_g'
  if (/\bmw\b/i.test(columns.intensity)) return 'mw'
  return 'w_g'
}

// What is wrong with the chosen columns as a heating ramp; an empty list means it can be
// analysed.
export function checkThermalData(dataset: Dataset, columns: ThermalColumns): ThermalProblem[] {
  if (columns.temperature === columns.intensity) return ['sameColumn']
  const { twoTheta: temperature, intensity } = extractPattern(
    dataset,
    columns.temperature,
    columns.intensity,
  )
  if (new Set(temperature).size < MIN_POINTS) return ['points']
  if (intensity.every((value) => value === intensity[0])) return ['flat']
  return []
}
