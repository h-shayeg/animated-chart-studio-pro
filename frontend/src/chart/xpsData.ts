import type { Dataset, XpsAxis, XpsMode } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 20
// Binding or kinetic energies in eV, as the analysis takes them.
export const ENERGY_LIMITS: [number, number] = [-50, 2000]
const MIN_SPAN = 5
const MAX_STEP = 2
const ORDERED_SHARE = 0.95
// A scan wider than this (eV) is a survey; a narrower one a region of one line.
const SURVEY_SPAN = 150

export type XpsProblem = 'sameColumn' | 'points' | 'range' | 'duplicates' | 'coarse' | 'flat'

export interface XpsColumns {
  energy: string
  intensity: string
}

function numericNames(dataset: Dataset): string[] {
  return dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name)
}

function columnValues(dataset: Dataset, name: string): number[] {
  const values: number[] = []
  for (const row of dataset.data) {
    const value = row[name]
    if (typeof value === 'number' && Number.isFinite(value)) values.push(value)
  }
  return values
}

// An energy column runs in one direction and stays within the energies of XPS.
function looksLikeEnergy(values: number[]): boolean {
  if (values.length < 2) return false
  let rising = 0
  let falling = 0
  for (let index = 1; index < values.length; index += 1) {
    const step = (values[index] ?? 0) - (values[index - 1] ?? 0)
    if (step >= 0) rising += 1
    if (step <= 0) falling += 1
  }
  const low = Math.min(...values)
  const high = Math.max(...values)
  return (
    Math.max(rising, falling) / (values.length - 1) >= ORDERED_SHARE &&
    low > ENERGY_LIMITS[0] &&
    high < ENERGY_LIMITS[1] &&
    high - low >= MIN_SPAN
  )
}

// Picks the energy column by its look and the counts column that follows it.
export function guessXpsColumns(dataset: Dataset): XpsColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const energy = names.find((name) => looksLikeEnergy(columnValues(dataset, name))) ?? names[0]
  if (energy === undefined) return null
  const after = names.slice(names.indexOf(energy) + 1)
  const intensity = after[0] ?? names.find((name) => name !== energy)
  if (intensity === undefined) return null
  return { energy, intensity }
}

// Kinetic energies when the column says so, binding energies otherwise; a survey when the scan
// is wide, a region when it is narrow.
export function guessXpsScan(
  dataset: Dataset,
  columns: XpsColumns,
): { axis: XpsAxis; mode: XpsMode } {
  const name = columns.energy.toLowerCase()
  const axis: XpsAxis = /kinetic|\bke\b|k\.e\./.test(name) ? 'kinetic' : 'binding'
  const values = columnValues(dataset, columns.energy)
  const span = values.length > 0 ? Math.max(...values) - Math.min(...values) : 0
  return { axis, mode: span > SURVEY_SPAN ? 'survey' : 'region' }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What is wrong with the chosen columns as an XPS spectrum; an empty list means it can be
// analysed.
export function checkXpsData(dataset: Dataset, columns: XpsColumns): XpsProblem[] {
  if (columns.energy === columns.intensity) return ['sameColumn']
  const { twoTheta: energy, intensity } = extractPattern(dataset, columns.energy, columns.intensity)
  if (energy.length < MIN_POINTS) return ['points']

  const problems: XpsProblem[] = []
  const first = energy[0] ?? 0
  const last = energy[energy.length - 1] ?? 0
  if (first <= ENERGY_LIMITS[0] || last >= ENERGY_LIMITS[1] || last - first < MIN_SPAN) {
    problems.push('range')
  }
  const steps = energy.slice(1).map((value, index) => value - (energy[index] ?? 0))
  if (steps.some((step) => step <= 0)) problems.push('duplicates')
  else if (median(steps) > MAX_STEP) problems.push('coarse')
  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
