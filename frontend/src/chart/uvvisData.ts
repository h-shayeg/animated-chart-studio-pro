import type { Dataset, UvVisYKind } from '../api'
import { extractPattern } from './xrd'

export const MIN_POINTS = 30
// From the far ultraviolet to the near infrared, in nm.
export const WAVELENGTH_LIMITS: [number, number] = [100, 3500]
const MIN_SPAN = 50
const MAX_STEP = 10
const ORDERED_SHARE = 0.95

export type UvVisProblem =
  'columns' | 'sameColumn' | 'points' | 'range' | 'duplicates' | 'coarse' | 'flat'

export interface UvVisColumns {
  wavelength: string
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

// A wavelength column runs in one direction and stays between the far ultraviolet and the near
// infrared.
function looksLikeWavelength(values: number[]): boolean {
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
    low > WAVELENGTH_LIMITS[0] &&
    high < WAVELENGTH_LIMITS[1] &&
    high - low >= MIN_SPAN
  )
}

// Picks the wavelength column by its look and the intensity column that follows it.
export function guessUvVisColumns(dataset: Dataset): UvVisColumns | null {
  const names = numericNames(dataset)
  if (names.length < 2) return null
  const wavelength =
    names.find((name) => looksLikeWavelength(columnValues(dataset, name))) ?? names[0]
  if (wavelength === undefined) return null
  const after = names.slice(names.indexOf(wavelength) + 1)
  const intensity = after[0] ?? names.find((name) => name !== wavelength)
  if (intensity === undefined) return null
  return { wavelength, intensity }
}

// What the intensity column holds, from its name and then its values: absorbance stays within a
// few units, while transmittance and reflectance in percent go well above that.
export function guessUvVisYKind(dataset: Dataset, column: string): UvVisYKind {
  const values = columnValues(dataset, column)
  const highest = values.length > 0 ? Math.max(...values) : 0
  const percent = highest > 1.5
  const name = column.toLowerCase()
  if (/abs|\ba\b|\(a\)|o\.?d\b/.test(name)) return 'absorbance'
  if (/refl|%r|r%|\br\b|\(r\)/.test(name)) return percent ? 'reflectance_percent' : 'reflectance'
  if (/trans|%t|t%|\bt\b|\(t\)/.test(name)) {
    return percent ? 'transmittance_percent' : 'transmittance'
  }
  return highest > 6 ? 'transmittance_percent' : 'absorbance'
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What is wrong with the chosen columns as a UV-Vis spectrum.
// An empty list means the data can be analysed.
export function checkUvVisData(dataset: Dataset, columns: UvVisColumns): UvVisProblem[] {
  if (columns.wavelength === columns.intensity) return ['sameColumn']
  const { twoTheta: wavelength, intensity } = extractPattern(
    dataset,
    columns.wavelength,
    columns.intensity,
  )
  if (wavelength.length < MIN_POINTS) return ['points']

  const problems: UvVisProblem[] = []
  const first = wavelength[0] ?? 0
  const last = wavelength[wavelength.length - 1] ?? 0
  if (first <= WAVELENGTH_LIMITS[0] || last >= WAVELENGTH_LIMITS[1] || last - first < MIN_SPAN) {
    problems.push('range')
  }

  const steps = wavelength.slice(1).map((value, index) => value - (wavelength[index] ?? 0))
  if (steps.some((step) => step <= 0)) problems.push('duplicates')
  else if (median(steps) > MAX_STEP) problems.push('coarse')

  if (intensity.every((value) => value === intensity[0])) problems.push('flat')
  return problems
}
