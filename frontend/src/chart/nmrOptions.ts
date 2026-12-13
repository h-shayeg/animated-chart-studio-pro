import type { NmrBaseline, NmrNucleus, NmrOptions, NmrReference, NmrSolvent, NmrUnit } from '../api'

export type NmrFieldId =
  | 'frequency'
  | 'maxCoupling'
  | 'minIntegral'
  | 'integralReference'
  | 'referenceCount'
  | 'standardConcentration'

// An empty integral reference takes the smallest signal; an empty concentration gives none.
export const NMR_INITIAL_VALUES: Record<NmrFieldId, string> = {
  frequency: '400',
  maxCoupling: '20',
  minIntegral: '1',
  integralReference: '',
  referenceCount: '1',
  standardConcentration: '',
}

export interface NmrChoices {
  nucleus: NmrNucleus
  unit: NmrUnit
  solvent: NmrSolvent
  reference: NmrReference
  baseline: NmrBaseline
}

// No solvent at first: referencing to a wrong one would move the axis.
export const NMR_INITIAL_CHOICES: NmrChoices = {
  nucleus: '1h',
  unit: 'ppm',
  solvent: 'none',
  reference: 'solvent',
  baseline: 'auto',
}

export const NMR_SOLVENTS: NmrSolvent[] = [
  'none',
  'cdcl3',
  'dmso-d6',
  'd2o',
  'cd3od',
  'acetone-d6',
  'cd3cn',
  'c6d6',
  'cd2cl2',
]

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<NmrFieldId, string>, id: NmrFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<NmrFieldId, string>, id: NmrFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readNmrOptions(
  values: Record<NmrFieldId, string>,
  choices: NmrChoices,
): NmrOptions | null {
  const options: NmrOptions = {
    nucleus: choices.nucleus,
    shift_unit: choices.unit,
    frequency: required(values, 'frequency'),
    solvent: choices.solvent,
    reference: choices.reference,
    baseline: choices.baseline,
    max_coupling: required(values, 'maxCoupling'),
    min_integral: required(values, 'minIntegral'),
    integral_reference: read(values, 'integralReference'),
    reference_count: required(values, 'referenceCount'),
    standard_concentration: read(values, 'standardConcentration'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
