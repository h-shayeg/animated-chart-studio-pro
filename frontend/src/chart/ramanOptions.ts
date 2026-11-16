import type { RamanOptions } from '../api'

export type RamanBaseline = RamanOptions['baseline_method']
export type RamanShape = RamanOptions['peak_shape']

export type RamanFieldId =
  | 'smoothing'
  | 'despikeThreshold'
  | 'baselineSmoothness'
  | 'baselineWindow'
  | 'prominence'
  | 'distance'
  | 'laser'
  | 'tolerance'

export const RAMAN_INITIAL_VALUES: Record<RamanFieldId, string> = {
  smoothing: '7',
  despikeThreshold: '8',
  baselineSmoothness: '6',
  baselineWindow: '150',
  prominence: '3',
  distance: '8',
  laser: '532',
  tolerance: '10',
}

export interface RamanChoices {
  baseline: RamanBaseline
  despike: boolean
  shape: RamanShape
}

export const RAMAN_INITIAL_CHOICES: RamanChoices = {
  baseline: 'arpls',
  despike: false,
  shape: 'lorentzian',
}

function read(values: Record<RamanFieldId, string>, id: RamanFieldId): number {
  const text = values[id].trim()
  return text === '' ? Number.NaN : Number(text)
}

// Turns what was typed into the options of the analysis, or null when a field is not a number.
export function readRamanOptions(
  values: Record<RamanFieldId, string>,
  choices: RamanChoices,
): RamanOptions | null {
  const options: RamanOptions = {
    laser_wavelength: read(values, 'laser'),
    despike: choices.despike,
    despike_threshold: read(values, 'despikeThreshold'),
    smoothing_window: Math.round(read(values, 'smoothing')),
    baseline_method: choices.baseline,
    baseline_smoothness: read(values, 'baselineSmoothness'),
    baseline_window: read(values, 'baselineWindow'),
    min_prominence: read(values, 'prominence'),
    min_distance: read(values, 'distance'),
    peak_shape: choices.shape,
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}

// How far a peak may be from a reference band to count as the same band, or null when invalid.
export function readRamanTolerance(values: Record<RamanFieldId, string>): number | null {
  const value = read(values, 'tolerance')
  return Number.isFinite(value) && value > 0 ? value : null
}
