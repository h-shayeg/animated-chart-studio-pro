import type { MsMode, MsOptions, MsPolarity, MsToleranceUnit } from '../api'

export type MsFieldId = 'tolerance' | 'minIntensity' | 'maxCharge' | 'formula'

// An empty formula looks for none.
export const MS_INITIAL_VALUES: Record<MsFieldId, string> = {
  tolerance: '10',
  minIntensity: '1',
  maxCharge: '3',
  formula: '',
}

export interface MsChoices {
  polarity: MsPolarity
  mode: MsMode
  unit: MsToleranceUnit
}

export const MS_INITIAL_CHOICES: MsChoices = { polarity: 'positive', mode: 'auto', unit: 'ppm' }

function number(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text)
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readMsOptions(
  values: Record<MsFieldId, string>,
  choices: MsChoices,
): MsOptions | null {
  const tolerance = number(values.tolerance)
  const minIntensity = number(values.minIntensity)
  const maxCharge = number(values.maxCharge)
  if (![tolerance, minIntensity, maxCharge].every(Number.isFinite)) return null
  if (!Number.isInteger(maxCharge)) return null
  const formula = values.formula.trim()
  return {
    polarity: choices.polarity,
    mode: choices.mode,
    tolerance,
    tolerance_unit: choices.unit,
    min_intensity: minIntensity,
    max_charge: maxCharge,
    formula: formula === '' ? null : formula,
  }
}
