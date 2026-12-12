import type { FtirOptions, FtirYKind } from '../api'

export type FtirBaseline = FtirOptions['baseline_method']

export type FtirFieldId =
  'smoothing' | 'baselineSmoothness' | 'prominence' | 'distance' | 'tolerance'

export const FTIR_INITIAL_VALUES: Record<FtirFieldId, string> = {
  smoothing: '9',
  baselineSmoothness: '7',
  prominence: '3',
  distance: '10',
  tolerance: '10',
}

export interface FtirChoices {
  // What the intensity column holds.
  yKind: FtirYKind
  baseline: FtirBaseline
}

export const FTIR_INITIAL_CHOICES: FtirChoices = {
  yKind: 'transmittance_percent',
  baseline: 'rubberband',
}

function read(values: Record<FtirFieldId, string>, id: FtirFieldId): number {
  const text = values[id].trim()
  return text === '' ? Number.NaN : Number(text)
}

// Turns what was typed into the options of the analysis, or null when a field is not a number.
export function readFtirOptions(
  values: Record<FtirFieldId, string>,
  choices: FtirChoices,
): FtirOptions | null {
  const options: FtirOptions = {
    y_kind: choices.yKind,
    smoothing_window: Math.round(read(values, 'smoothing')),
    baseline_method: choices.baseline,
    baseline_smoothness: read(values, 'baselineSmoothness'),
    min_prominence: read(values, 'prominence'),
    min_distance: read(values, 'distance'),
    tolerance: read(values, 'tolerance'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
