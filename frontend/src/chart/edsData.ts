import type { Dataset, EdsUnit } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 50
const MAX_STEP_KEV = 0.1
// An energy column whose largest value is above this is in eV.
const EV_ABOVE = 200

export type EdsProblem = 'sameColumn' | 'points' | 'range' | 'duplicates' | 'coarse' | 'flat'

export interface EdsColumns {
  energy: string
  // The counts, named as the shared workspace names every tool's signal.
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

// The energy column rises from channel to channel; the counts column follows it.
export function guessEdsColumns(dataset: Dataset): EdsColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const rising = (name: string) => {
    const values = columnValues(dataset, name)
    return (
      values.length > 1 &&
      values.every((value, index) => index === 0 || value > (values[index - 1] ?? 0))
    )
  }
  const energy =
    names.find((name) => /energy|kev|\bev\b/i.test(name) && rising(name)) ??
    names.find(rising) ??
    names[0]
  if (energy === undefined) return null
  const after = names.slice(names.indexOf(energy) + 1)
  const intensity = after[0] ?? names.find((name) => name !== energy)
  if (intensity === undefined) return null
  return { energy, intensity }
}

// eV when the column name says so or the energies run past 200; keV otherwise.
export function guessEdsUnit(dataset: Dataset, columns: EdsColumns): EdsUnit {
  if (/\(ev\)|\bev\b/i.test(columns.energy) && !/kev/i.test(columns.energy)) return 'ev'
  if (/kev/i.test(columns.energy)) return 'kev'
  const values = columnValues(dataset, columns.energy)
  return values.length > 0 && Math.max(...values) > EV_ABOVE ? 'ev' : 'kev'
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What is wrong with the chosen columns as an EDS spectrum; an empty list means it can be
// analysed. The unit is read from the column as guessEdsUnit does.
export function checkEdsData(dataset: Dataset, columns: EdsColumns): EdsProblem[] {
  if (columns.energy === columns.intensity) return ['sameColumn']
  const unit = guessEdsUnit(dataset, columns)
  const { twoTheta: raw, intensity } = extractPattern(dataset, columns.energy, columns.intensity)
  if (raw.length < MIN_POINTS) return ['points']
  const energy = unit === 'ev' ? raw.map((value) => value / 1000) : raw
  const problems: EdsProblem[] = []
  const last = energy[energy.length - 1] ?? 0
  if ((energy[0] ?? 0) < -1 || last > 100 || last < 1) problems.push('range')
  const steps = energy.slice(1).map((value, index) => value - (energy[index] ?? 0))
  if (steps.some((step) => step <= 0)) problems.push('duplicates')
  else if (median(steps) > MAX_STEP_KEV) problems.push('coarse')
  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
