import type {
  DscEndo,
  DscHeatFlowUnit,
  TemperatureUnit,
  TgaMassUnit,
  ThermalMode,
  ThermalOptions,
} from '../api'

export type ThermalFieldId =
  | 'smoothing'
  | 'minStep'
  | 'molarMass'
  | 'sampleMass'
  | 'heatingRate'
  | 'tgStart'
  | 'tgEnd'
  | 'referenceEnthalpy'
  | 'minEnthalpy'

// Empty fields are not used: no molar mass, no sample mass, no glass transition, no crystallinity.
export const THERMAL_INITIAL_VALUES: Record<ThermalFieldId, string> = {
  smoothing: '5',
  minStep: '0.5',
  molarMass: '',
  sampleMass: '',
  heatingRate: '10',
  tgStart: '',
  tgEnd: '',
  referenceEnthalpy: '',
  minEnthalpy: '0.5',
}

export interface ThermalChoices {
  mode: ThermalMode
  temperatureUnit: TemperatureUnit
  massUnit: TgaMassUnit
  flowUnit: DscHeatFlowUnit
  endo: DscEndo
}

// Exothermic up is how most instruments draw DSC curves.
export const THERMAL_INITIAL_CHOICES: ThermalChoices = {
  mode: 'tga',
  temperatureUnit: 'c',
  massUnit: 'percent',
  flowUnit: 'w_g',
  endo: 'down',
}

// A number, null for an empty field, or NaN for text that is not a number.
function read(values: Record<ThermalFieldId, string>, id: ThermalFieldId): number | null {
  const text = values[id].trim()
  return text === '' ? null : Number(text)
}

function required(values: Record<ThermalFieldId, string>, id: ThermalFieldId): number {
  return read(values, id) ?? Number.NaN
}

// Turns what was typed into the options of the analysis, or null when a field is not valid.
export function readThermalOptions(
  values: Record<ThermalFieldId, string>,
  choices: ThermalChoices,
): ThermalOptions | null {
  const options: ThermalOptions = {
    mode: choices.mode,
    temperature_unit: choices.temperatureUnit,
    mass_unit: choices.massUnit,
    smoothing: required(values, 'smoothing'),
    min_step: required(values, 'minStep'),
    molar_mass: read(values, 'molarMass'),
    heat_flow_unit: choices.flowUnit,
    sample_mass: read(values, 'sampleMass'),
    heating_rate: required(values, 'heatingRate'),
    endo: choices.endo,
    tg_start: read(values, 'tgStart'),
    tg_end: read(values, 'tgEnd'),
    reference_enthalpy: read(values, 'referenceEnthalpy'),
    min_enthalpy: required(values, 'minEnthalpy'),
  }
  const numbers = Object.values(options).filter(
    (value): value is number => typeof value === 'number',
  )
  return numbers.every((value) => Number.isFinite(value)) ? options : null
}
