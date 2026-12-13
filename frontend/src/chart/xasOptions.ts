import type { XasOptions, XasUnit } from '../api'

export type XasFieldId =
  'e0' | 'pre1' | 'pre2' | 'norm1' | 'norm2' | 'rbkg' | 'kmin' | 'kmax' | 'dk'

// Empty E0, norm2 and kmax leave them to the data.
export const XAS_INITIAL_VALUES: Record<XasFieldId, string> = {
  e0: '',
  pre1: '-150',
  pre2: '-30',
  norm1: '100',
  norm2: '',
  rbkg: '1',
  kmin: '2',
  kmax: '',
  dk: '1',
}

export type XasWeight = '1' | '2' | '3'
export type XasOrder = 'auto' | '0' | '1' | '2'

export interface XasChoices {
  unit: XasUnit
  kweight: XasWeight
  order: XasOrder
}

export const XAS_INITIAL_CHOICES: XasChoices = { unit: 'ev', kweight: '2', order: 'auto' }

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<XasFieldId, string>, id: XasFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<XasFieldId, string>, id: XasFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readXasOptions(
  values: Record<XasFieldId, string>,
  choices: XasChoices,
): XasOptions | null {
  const options: XasOptions = {
    energy_unit: choices.unit,
    e0: read(values, 'e0'),
    pre1: required(values, 'pre1'),
    pre2: required(values, 'pre2'),
    norm1: required(values, 'norm1'),
    norm2: read(values, 'norm2'),
    normalization_order: choices.order === 'auto' ? null : Number(choices.order),
    rbkg: required(values, 'rbkg'),
    kweight: Number(choices.kweight),
    kmin: required(values, 'kmin'),
    kmax: read(values, 'kmax'),
    dk: required(values, 'dk'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
