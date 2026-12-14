import type { Dataset } from '../api'
import { extractPattern } from './xrd'

// A list of centroids can be short.
export const MIN_POINTS = 1

export type MsProblem = 'sameColumn' | 'points' | 'duplicates' | 'flat'

export interface MsColumns {
  mz: string
  // The spectrum, named as the shared workspace names every tool's signal.
  intensity: string
}

function numericNames(dataset: Dataset): string[] {
  return dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name)
}

// The m/z column by its name, else the first; the intensity column by its name, else the next.
export function guessMsColumns(dataset: Dataset): MsColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const mz = names.find((name) => /m\s*\/\s*z|\bmz\b|mass/i.test(name)) ?? names[0]
  if (mz === undefined) return null
  const others = names.filter((name) => name !== mz)
  const intensity =
    others.find((name) => /intens|abund|count|signal/i.test(name)) ??
    names.slice(names.indexOf(mz) + 1)[0] ??
    others[0]
  if (intensity === undefined) return null
  return { mz, intensity }
}

// What is wrong with the chosen columns as a mass spectrum; an empty list means it can be
// analysed.
export function checkMsData(dataset: Dataset, columns: MsColumns): MsProblem[] {
  if (columns.mz === columns.intensity) return ['sameColumn']
  const { twoTheta: mz, intensity } = extractPattern(dataset, columns.mz, columns.intensity)
  if (mz.length < MIN_POINTS) return ['points']
  const problems: MsProblem[] = []
  if (new Set(mz).size !== mz.length) problems.push('duplicates')
  if (intensity.every((value) => value <= 0)) problems.push('flat')
  return problems
}
