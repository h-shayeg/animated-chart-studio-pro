import type { UvVisOptions, UvVisTransition, UvVisYKind } from '../api'

export type UvVisFieldId =
  | 'smoothing'
  | 'prominence'
  | 'distance'
  | 'fitLow'
  | 'fitHigh'
  | 'epsilon'
  | 'pathLength'
  | 'concentrationWavelength'

// Empty fit ends find the straight part of the edge automatically; an empty coefficient leaves
// the concentration out; an empty wavelength takes the tallest peak.
export const UVVIS_INITIAL_VALUES: Record<UvVisFieldId, string> = {
  smoothing: '7',
  prominence: '5',
  distance: '10',
  fitLow: '',
  fitHigh: '',
  epsilon: '',
  pathLength: '1',
  concentrationWavelength: '',
}

export interface UvVisChoices {
  // What the intensity column holds.
  yKind: UvVisYKind
  transition: UvVisTransition
}

export const UVVIS_INITIAL_CHOICES: UvVisChoices = {
  yKind: 'absorbance',
  transition: 'direct',
}

export function isReflectance(kind: UvVisYKind): boolean {
  return kind === 'reflectance' || kind === 'reflectance_percent'
}

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<UvVisFieldId, string>, id: UvVisFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<UvVisFieldId, string>, id: UvVisFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Turns what was typed into the options of the analysis, or null when a field that must be a
// number is not one, or only one end of the fit range is given.
export function readUvVisOptions(
  values: Record<UvVisFieldId, string>,
  choices: UvVisChoices,
): UvVisOptions | null {
  const fitLow = read(values, 'fitLow')
  const fitHigh = read(values, 'fitHigh')
  if ((fitLow === null) !== (fitHigh === null)) return null
  const options: UvVisOptions = {
    y_kind: choices.yKind,
    smoothing_window: Math.round(required(values, 'smoothing')),
    min_prominence: required(values, 'prominence'),
    min_distance: required(values, 'distance'),
    transition: choices.transition,
    fit_low: fitLow,
    fit_high: fitHigh,
    epsilon: read(values, 'epsilon'),
    path_length: required(values, 'pathLength'),
    concentration_wavelength: read(values, 'concentrationWavelength'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
