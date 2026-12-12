import type { Dataset, FtirYKind } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 30
// Far- to near-infrared, in cm⁻¹.
export const WAVENUMBER_LIMITS: [number, number] = [0, 15000]
const MIN_SPAN = 200
const MAX_STEP = 16
const ORDERED_SHARE = 0.95

export type FtirProblem =
  'columns' | 'sameColumn' | 'points' | 'range' | 'duplicates' | 'coarse' | 'flat'

export interface FtirColumns {
  wavenumber: string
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

// A wavenumber column runs in one direction (instruments usually write it from high to low) and
// stays within the infrared.
function looksLikeWavenumber(values: number[]): boolean {
  if (values.length < 2) return false
  let rising = 0
  let falling = 0
  for (let index = 1; index < values.length; index += 1) {
    const step = (values[index] ?? 0) - (values[index - 1] ?? 0)
    if (step >= 0) rising += 1
    if (step <= 0) falling += 1
  }
  const ordered = Math.max(rising, falling) / (values.length - 1)
  const low = Math.min(...values)
  const high = Math.max(...values)
  return (
    ordered >= ORDERED_SHARE &&
    low > WAVENUMBER_LIMITS[0] &&
    high < WAVENUMBER_LIMITS[1] &&
    high - low >= MIN_SPAN
  )
}

// Picks the wavenumber column by its look and the intensity column that follows it.
export function guessFtirColumns(dataset: Dataset): FtirColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const wavenumber =
    names.find((name) => looksLikeWavenumber(columnValues(dataset, name))) ?? names[0]
  if (wavenumber === undefined) return null
  const after = names.slice(names.indexOf(wavenumber) + 1)
  const intensity = after[0] ?? names.find((name) => name !== wavenumber)
  if (intensity === undefined) return null
  return { wavenumber, intensity }
}

// What the intensity column holds, from its name and then its values: transmittance in percent
// goes well above 1, absorbance stays within a few units.
export function guessYKind(dataset: Dataset, column: string): FtirYKind {
  const values = columnValues(dataset, column)
  const highest = values.length > 0 ? Math.max(...values) : 0
  const name = column.toLowerCase()
  if (/abs|\ba\b|\(a\)/.test(name)) return 'absorbance'
  if (/trans|%t|t%|\bt\b|\(t\)|percent/.test(name)) {
    return highest > 1.5 ? 'transmittance_percent' : 'transmittance'
  }
  return highest > 5 ? 'transmittance_percent' : 'absorbance'
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What is wrong with the chosen columns as an infrared spectrum.
// An empty list means the data can be analysed.
export function checkFtirData(dataset: Dataset, columns: FtirColumns): FtirProblem[] {
  if (columns.wavenumber === columns.intensity) return ['sameColumn']
  const { twoTheta: wavenumber, intensity } = extractPattern(
    dataset,
    columns.wavenumber,
    columns.intensity,
  )
  if (wavenumber.length < MIN_POINTS) return ['points']

  const problems: FtirProblem[] = []
  const first = wavenumber[0] ?? 0
  const last = wavenumber[wavenumber.length - 1] ?? 0
  if (first <= WAVENUMBER_LIMITS[0] || last >= WAVENUMBER_LIMITS[1] || last - first < MIN_SPAN) {
    problems.push('range')
  }

  const steps = wavenumber.slice(1).map((value, index) => value - (wavenumber[index] ?? 0))
  if (steps.some((step) => step <= 0)) problems.push('duplicates')
  else if (median(steps) > MAX_STEP) problems.push('coarse')

  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
