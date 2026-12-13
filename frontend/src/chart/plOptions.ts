import type { PlAxis, PlOptions, PlShape } from '../api'

export type PlBaseline = PlOptions['baseline_method']

export type PlFieldId =
  'smoothing' | 'despikeThreshold' | 'baselineSmoothness' | 'prominence' | 'distance' | 'excitation'

// An empty excitation wavelength names no excitation light.
export const PL_INITIAL_VALUES: Record<PlFieldId, string> = {
  smoothing: '5',
  despikeThreshold: '8',
  baselineSmoothness: '6',
  prominence: '5',
  distance: '10',
  excitation: '',
}

export interface PlChoices {
  despike: boolean
  baseline: PlBaseline
  shape: PlShape
  axis: PlAxis
}

export const PL_INITIAL_CHOICES: PlChoices = {
  despike: false,
  baseline: 'offset',
  shape: 'gaussian',
  axis: 'energy',
}

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<PlFieldId, string>, id: PlFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<PlFieldId, string>, id: PlFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Turns what was typed into the options of the analysis, or null when a field is not a number.
export function readPlOptions(
  values: Record<PlFieldId, string>,
  choices: PlChoices,
): PlOptions | null {
  const options: PlOptions = {
    despike: choices.despike,
    despike_threshold: required(values, 'despikeThreshold'),
    smoothing_window: Math.round(required(values, 'smoothing')),
    baseline_method: choices.baseline,
    baseline_smoothness: required(values, 'baselineSmoothness'),
    min_prominence: required(values, 'prominence'),
    min_distance: required(values, 'distance'),
    band_shape: choices.shape,
    fit_axis: choices.axis,
    excitation_wavelength: read(values, 'excitation'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
