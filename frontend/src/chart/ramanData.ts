import type { Dataset } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 30
export const SHIFT_LIMITS: [number, number] = [-2000, 10000]
const MIN_SPAN = 100
const MAX_STEP = 10
const ORDERED_SHARE = 0.95

export type RamanProblem =
  'columns' | 'sameColumn' | 'points' | 'range' | 'duplicates' | 'coarse' | 'flat'

export interface RamanColumns {
  shift: string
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

// A Raman shift column runs in one direction (some instruments write it from high to low) and
// stays within the range of Raman shifts.
function looksLikeShift(values: number[]): boolean {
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
    low > SHIFT_LIMITS[0] &&
    high < SHIFT_LIMITS[1] &&
    high - low >= MIN_SPAN
  )
}

// A row-number column counts 0, 1, 2, … or 1, 2, 3, … Unlike an angle in XRD, a Raman shift may
// start at zero, so such a column would otherwise pass for the shift.
function looksLikeRowNumber(values: number[]): boolean {
  const first = values[0]
  if (first !== 0 && first !== 1) return false
  return values.every((value, index) => value === first + index)
}

// Picks the shift column by its look and the intensity column that follows it.
export function guessRamanColumns(dataset: Dataset): RamanColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const shift =
    names.find((name) => {
      const values = columnValues(dataset, name)
      return looksLikeShift(values) && !looksLikeRowNumber(values)
    }) ?? names[0]
  if (shift === undefined) return null
  const after = names.slice(names.indexOf(shift) + 1)
  const intensity = after[0] ?? names.find((name) => name !== shift)
  if (intensity === undefined) return null
  return { shift, intensity }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What is wrong with the chosen columns as a Raman spectrum.
// An empty list means the data can be analysed.
export function checkRamanData(dataset: Dataset, columns: RamanColumns): RamanProblem[] {
  if (columns.shift === columns.intensity) return ['sameColumn']
  const { twoTheta: shift, intensity } = extractPattern(dataset, columns.shift, columns.intensity)
  if (shift.length < MIN_POINTS) return ['points']

  const problems: RamanProblem[] = []
  const first = shift[0] ?? 0
  const last = shift[shift.length - 1] ?? 0
  if (first <= SHIFT_LIMITS[0] || last >= SHIFT_LIMITS[1] || last - first < MIN_SPAN) {
    problems.push('range')
  }

  const steps = shift.slice(1).map((value, index) => value - (shift[index] ?? 0))
  if (steps.some((step) => step <= 0)) problems.push('duplicates')
  else if (median(steps) > MAX_STEP) problems.push('coarse')

  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
