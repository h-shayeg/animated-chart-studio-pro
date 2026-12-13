import type { Dataset, NmrNucleus, NmrUnit } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 100
// Shifts beyond this are in Hz.
const HZ_BEYOND = 1000

export type NmrProblem = 'sameColumn' | 'points' | 'duplicates' | 'flat'

export interface NmrColumns {
  shift: string
  // The spectrum, named as the shared workspace names every tool's signal.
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

function limits(values: number[]): [number, number] {
  let low = Infinity
  let high = -Infinity
  for (const value of values) {
    if (value < low) low = value
    if (value > high) high = value
  }
  return [low, high]
}

// The shift column by its name (ppm, shift, Hz), else the first; the spectrum is the column named
// as an intensity, else the next one.
export function guessNmrColumns(dataset: Dataset): NmrColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const shift = names.find((name) => /ppm|shift|δ|delta|\bhz\b/i.test(name)) ?? names[0]
  if (shift === undefined) return null
  const others = names.filter((name) => name !== shift)
  const intensity =
    others.find((name) => /intens|real|amplitude|signal/i.test(name)) ??
    names.slice(names.indexOf(shift) + 1)[0] ??
    others[0]
  if (intensity === undefined) return null
  return { shift, intensity }
}

// Hz when the column says so or the shifts run into the thousands; ppm otherwise.
export function guessNmrUnit(dataset: Dataset, columns: NmrColumns): NmrUnit {
  if (/ppm/i.test(columns.shift)) return 'ppm'
  if (/\bhz\b/i.test(columns.shift)) return 'hz'
  const [low, high] = limits(columnValues(dataset, columns.shift))
  return Math.max(Math.abs(low), Math.abs(high)) > HZ_BEYOND ? 'hz' : 'ppm'
}

// 1H spectra span a few ppm near 0 to 15, 13C ones up to about 230; other ranges keep the choice.
export function guessNmrNucleus(
  dataset: Dataset,
  columns: NmrColumns,
  current: NmrNucleus,
): NmrNucleus {
  if (guessNmrUnit(dataset, columns) !== 'ppm') return current
  const [low, high] = limits(columnValues(dataset, columns.shift))
  if (low >= -10 && high <= 25 && high - low <= 40) return '1h'
  if (low >= -30 && high <= 260 && high - low > 40) return '13c'
  return current
}

// The frequency a JCAMP-DX file gives, carried in the name of its shift column: "(ppm, 400.13 MHz)".
export function guessNmrFrequency(columns: NmrColumns): string | null {
  const match = /([\d.]+)\s*MHz/i.exec(columns.shift)
  return match?.[1] ?? null
}

// What is wrong with the chosen columns as an NMR spectrum; an empty list means it can be
// analysed.
export function checkNmrData(dataset: Dataset, columns: NmrColumns): NmrProblem[] {
  if (columns.shift === columns.intensity) return ['sameColumn']
  const { twoTheta: shift, intensity } = extractPattern(dataset, columns.shift, columns.intensity)
  if (shift.length < MIN_POINTS) return ['points']
  const problems: NmrProblem[] = []
  if (new Set(shift).size !== shift.length) problems.push('duplicates')
  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
