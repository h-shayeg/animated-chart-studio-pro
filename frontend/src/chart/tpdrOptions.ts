import type { TemperatureUnit, TpdrBaseline, TpdrMode, TpdrOptions, TpdrShape } from '../api'

export type TpdrFieldId =
  | 'heatingRate'
  | 'rangeStart'
  | 'rangeEnd'
  | 'smoothing'
  | 'minProminence'
  | 'positions'
  | 'calibration'
  | 'sampleMass'
  | 'prefactor'

// Empty fields are not used: the whole curve, the peaks found, no amounts.
export const TPDR_INITIAL_VALUES: Record<TpdrFieldId, string> = {
  heatingRate: '10',
  rangeStart: '',
  rangeEnd: '',
  smoothing: '5',
  minProminence: '3',
  positions: '',
  calibration: '',
  sampleMass: '',
  prefactor: '1e13',
}

export type YesNo = 'yes' | 'no'

export interface TpdrChoices {
  mode: TpdrMode
  temperatureUnit: TemperatureUnit
  baseline: TpdrBaseline
  shape: TpdrShape
  invert: YesNo
  shoulders: YesNo
}

export const TPDR_INITIAL_CHOICES: TpdrChoices = {
  mode: 'tpr',
  temperatureUnit: 'c',
  baseline: 'linear',
  shape: 'gaussian',
  invert: 'no',
  shoulders: 'yes',
}

// The most positions that can be typed.
export const MAX_POSITIONS = 12

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<TpdrFieldId, string>, id: TpdrFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<TpdrFieldId, string>, id: TpdrFieldId): number {
  return read(values, id) ?? Number.NaN
}

// "210, 255 520" as numbers; null for an empty field, and NaN in the list for anything else.
export function readPositions(text: string): number[] | null {
  const parts = text.split(/[\s,;،]+/).filter((part) => part !== '')
  if (parts.length === 0) return null
  if (parts.length > MAX_POSITIONS) return [Number.NaN]
  return parts.map(Number)
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readTpdrOptions(
  values: Record<TpdrFieldId, string>,
  choices: TpdrChoices,
): TpdrOptions | null {
  const positions = readPositions(values.positions)
  const options: TpdrOptions = {
    mode: choices.mode,
    temperature_unit: choices.temperatureUnit,
    heating_rate: required(values, 'heatingRate'),
    range_start: read(values, 'rangeStart'),
    range_end: read(values, 'rangeEnd'),
    baseline: choices.baseline,
    invert: choices.invert === 'yes',
    smoothing: required(values, 'smoothing'),
    min_prominence: required(values, 'minProminence'),
    shoulders: choices.shoulders === 'yes',
    positions,
    shape: choices.shape,
    calibration: read(values, 'calibration'),
    sample_mass: read(values, 'sampleMass'),
    prefactor: required(values, 'prefactor'),
  }
  const numbers = [...Object.values(options), ...(positions ?? [])].filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
