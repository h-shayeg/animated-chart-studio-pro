import type { XpsAxis, XpsBackground, XpsCharge, XpsMode, XpsOptions, XpsSource } from '../api'

export type XpsFieldId =
  | 'smoothing'
  | 'prominence'
  | 'tolerance'
  | 'keExponent'
  | 'c1s'
  | 'lorentzian'
  | 'stateTolerance'
  // Typed as lists: element symbols, and component positions in eV.
  | 'elements'
  | 'positions'

// Empty elements and positions leave them to the analysis; an empty C 1s is needed only for a
// manual charge correction.
export const XPS_INITIAL_VALUES: Record<XpsFieldId, string> = {
  smoothing: '5',
  prominence: '2',
  tolerance: '1',
  keExponent: '0.6',
  c1s: '',
  lorentzian: '30',
  stateTolerance: '0.5',
  elements: '',
  positions: '',
}

export interface XpsChoices {
  mode: XpsMode
  source: XpsSource
  axis: XpsAxis
  charge: XpsCharge
  background: XpsBackground
}

export const XPS_INITIAL_CHOICES: XpsChoices = {
  mode: 'survey',
  source: 'al',
  axis: 'binding',
  charge: 'auto',
  background: 'shirley',
}

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<XpsFieldId, string>, id: XpsFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<XpsFieldId, string>, id: XpsFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Items typed with commas, spaces or semicolons between them, Persian commas too.
function items(text: string): string[] {
  return text
    .split(/[\s,;،]+/)
    .map((item) => item.trim())
    .filter((item) => item !== '')
}

// Element symbols, written in any case: "ti, O" is Ti and O. Undefined when one is not a symbol.
export function readElements(text: string): string[] | null | undefined {
  const symbols = items(text).map(
    (item) => item.charAt(0).toUpperCase() + item.slice(1).toLowerCase(),
  )
  if (symbols.length === 0) return null
  return symbols.every((symbol) => /^[A-Z][a-z]?$/.test(symbol)) ? symbols : undefined
}

// Positions in eV. Undefined when one is not a number.
export function readPositions(text: string): number[] | null | undefined {
  const numbers = items(text).map(Number)
  if (numbers.length === 0) return null
  return numbers.every((value) => Number.isFinite(value)) ? numbers : undefined
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readXpsOptions(
  values: Record<XpsFieldId, string>,
  choices: XpsChoices,
): XpsOptions | null {
  const elements = readElements(values.elements)
  const positions = readPositions(values.positions)
  if (elements === undefined || positions === undefined) return null
  const c1s = read(values, 'c1s')
  if (choices.charge === 'manual' && c1s === null) return null
  const options: XpsOptions = {
    energy_axis: choices.axis,
    source: choices.source,
    mode: choices.mode,
    charge_reference: choices.charge,
    c1s_measured: choices.charge === 'manual' ? c1s : null,
    smoothing_window: Math.round(required(values, 'smoothing')),
    background: choices.background,
    min_prominence: required(values, 'prominence'),
    tolerance: required(values, 'tolerance'),
    elements: choices.mode === 'survey' ? elements : null,
    ke_exponent: required(values, 'keExponent'),
    lorentzian_percent: required(values, 'lorentzian'),
    positions: choices.mode === 'region' ? positions : null,
    state_tolerance: required(values, 'stateTolerance'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
