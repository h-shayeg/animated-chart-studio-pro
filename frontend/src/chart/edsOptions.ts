import type { EdsOptions, EdsUnit } from '../api'
import { readElements } from './xpsOptions'

export type EdsFieldId =
  | 'beam'
  | 'resolution'
  | 'takeoff'
  | 'smoothing'
  | 'prominence'
  | 'tolerance'
  // Typed as a list of element symbols.
  | 'elements'

// An empty element list leaves the elements to the analysis.
export const EDS_INITIAL_VALUES: Record<EdsFieldId, string> = {
  beam: '15',
  resolution: '130',
  takeoff: '35',
  smoothing: '5',
  prominence: '1',
  tolerance: '30',
  elements: '',
}

export interface EdsChoices {
  unit: EdsUnit
  // Correct the calibration and resolution from the spectrum, or keep them as given.
  calibration: 'auto' | 'keep'
}

export const EDS_INITIAL_CHOICES: EdsChoices = { unit: 'kev', calibration: 'auto' }

function required(values: Record<EdsFieldId, string>, id: EdsFieldId): number {
  const text = values[id].trim()
  return text === '' ? Number.NaN : Number(text)
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readEdsOptions(
  values: Record<EdsFieldId, string>,
  choices: EdsChoices,
): EdsOptions | null {
  const elements = readElements(values.elements)
  if (elements === undefined) return null
  const options: EdsOptions = {
    energy_unit: choices.unit,
    beam_energy: required(values, 'beam'),
    resolution: required(values, 'resolution'),
    takeoff_angle: required(values, 'takeoff'),
    smoothing_window: Math.round(required(values, 'smoothing')),
    min_prominence: required(values, 'prominence'),
    tolerance: required(values, 'tolerance'),
    elements,
    calibrate: choices.calibration === 'auto',
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
