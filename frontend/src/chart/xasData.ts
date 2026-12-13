import type { Dataset, XasUnit } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 30
// An energy column whose largest value is below this is in keV.
const KEV_BELOW = 200

export type XasProblem = 'sameColumn' | 'points' | 'range' | 'duplicates' | 'flat'

export interface XasColumns {
  energy: string
  // mu(E), named as the shared workspace names every tool's signal.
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

function rising(dataset: Dataset, name: string): boolean {
  const values = columnValues(dataset, name)
  return (
    values.length > 1 &&
    values.every((value, index) => index === 0 || value > (values[index - 1] ?? 0))
  )
}

// The energy column rises; mu is the column named so, else the one after the energy.
export function guessXasColumns(dataset: Dataset): XasColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const energy =
    names.find((name) => /energy|\bev\b|kev/i.test(name) && rising(dataset, name)) ??
    names.find((name) => rising(dataset, name)) ??
    names[0]
  if (energy === undefined) return null
  const others = names.filter((name) => name !== energy)
  const intensity =
    others.find((name) => /\bmu\b|xmu|norm|absorb/i.test(name)) ??
    names.slice(names.indexOf(energy) + 1)[0] ??
    others[0]
  if (intensity === undefined) return null
  return { energy, intensity }
}

// keV when the column says so or the energies stay below 200; eV otherwise.
export function guessXasUnit(dataset: Dataset, columns: XasColumns): XasUnit {
  if (/kev/i.test(columns.energy)) return 'kev'
  if (/\bev\b|\(ev\)/i.test(columns.energy)) return 'ev'
  const values = columnValues(dataset, columns.energy)
  return values.length > 0 && Math.max(...values) < KEV_BELOW ? 'kev' : 'ev'
}

// What is wrong with the chosen columns as an XAS spectrum; an empty list means it can be
// analysed. The unit is read from the column as guessXasUnit does.
export function checkXasData(dataset: Dataset, columns: XasColumns): XasProblem[] {
  if (columns.energy === columns.intensity) return ['sameColumn']
  const { twoTheta: raw, intensity } = extractPattern(dataset, columns.energy, columns.intensity)
  if (raw.length < MIN_POINTS) return ['points']
  const scale = guessXasUnit(dataset, columns) === 'kev' ? 1000 : 1
  const energy = raw.map((value) => value * scale)
  const problems: XasProblem[] = []
  const first = energy[0] ?? 0
  const last = energy[energy.length - 1] ?? 0
  if (first < 50 || last > 150_000 || last - first < 20) problems.push('range')
  if (energy.slice(1).some((value, index) => value <= (energy[index] ?? 0))) {
    problems.push('duplicates')
  }
  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
