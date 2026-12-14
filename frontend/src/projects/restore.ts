// Turning saved settings and results back into the state of each tool. What comes back from the
// server is checked field by field: a field that is missing, of the wrong kind, or names a column
// the file does not have falls back to the tool's own default, so an old or damaged save still
// opens.
import type {
  TpdrBaseline,
  TpdrMode,
  TpdrShape,
  DscEndo,
  DscHeatFlowUnit,
  TemperatureUnit,
  TgaMassUnit,
  ThermalMode,
  Dataset,
  FtirYKind,
  PlAxis,
  PlShape,
  RamanIdentifyResult,
  UvVisTransition,
  UvVisYKind,
  EdsUnit,
  NmrBaseline,
  NmrNucleus,
  NmrReference,
  NmrSolvent,
  NmrUnit,
  MsMode,
  MsPolarity,
  MsToleranceUnit,
  XasUnit,
  XpsAxis,
  XpsBackground,
  XpsCharge,
  XpsMode,
  XpsSource,
  XrdIdentifyResult,
} from '../api'
import type { FtirOutcome } from '../chart/ftir'
import type { FtirColumns } from '../chart/ftirData'
import type { PlOutcome } from '../chart/pl'
import type { PlColumns } from '../chart/plData'
import {
  PL_INITIAL_CHOICES,
  PL_INITIAL_VALUES,
  type PlBaseline,
  type PlChoices,
  type PlFieldId,
} from '../chart/plOptions'
import type { EdsOutcome } from '../chart/eds'
import type { EdsColumns } from '../chart/edsData'
import {
  EDS_INITIAL_CHOICES,
  EDS_INITIAL_VALUES,
  type EdsChoices,
  type EdsFieldId,
} from '../chart/edsOptions'
import type { MsOutcome } from '../chart/ms'
import type { MsColumns } from '../chart/msData'
import {
  MS_INITIAL_CHOICES,
  MS_INITIAL_VALUES,
  type MsChoices,
  type MsFieldId,
} from '../chart/msOptions'
import type { NmrOutcome } from '../chart/nmr'
import type { NmrColumns } from '../chart/nmrData'
import {
  NMR_INITIAL_CHOICES,
  NMR_INITIAL_VALUES,
  NMR_SOLVENTS,
  type NmrChoices,
  type NmrFieldId,
} from '../chart/nmrOptions'
import type { ThermalOutcome } from '../chart/thermal'
import type { ThermalColumns } from '../chart/thermalData'
import {
  THERMAL_INITIAL_CHOICES,
  THERMAL_INITIAL_VALUES,
  type ThermalChoices,
  type ThermalFieldId,
} from '../chart/thermalOptions'
import type { TpdrOutcome } from '../chart/tpdr'
import type { TpdrColumns } from '../chart/tpdrData'
import {
  TPDR_INITIAL_CHOICES,
  TPDR_INITIAL_VALUES,
  type TpdrChoices,
  type TpdrFieldId,
  type YesNo,
} from '../chart/tpdrOptions'
import type { XasOutcome } from '../chart/xas'
import type { XasColumns } from '../chart/xasData'
import {
  XAS_INITIAL_CHOICES,
  XAS_INITIAL_VALUES,
  type XasChoices,
  type XasFieldId,
  type XasOrder,
  type XasWeight,
} from '../chart/xasOptions'
import type { XpsOutcome } from '../chart/xps'
import type { XpsColumns } from '../chart/xpsData'
import {
  XPS_INITIAL_CHOICES,
  XPS_INITIAL_VALUES,
  type XpsChoices,
  type XpsFieldId,
} from '../chart/xpsOptions'
import type { UvVisOutcome } from '../chart/uvvis'
import type { UvVisColumns } from '../chart/uvvisData'
import {
  UVVIS_INITIAL_CHOICES,
  UVVIS_INITIAL_VALUES,
  type UvVisChoices,
  type UvVisFieldId,
} from '../chart/uvvisOptions'
import {
  FTIR_INITIAL_CHOICES,
  FTIR_INITIAL_VALUES,
  type FtirBaseline,
  type FtirChoices,
  type FtirFieldId,
} from '../chart/ftirOptions'
import type { RamanOutcome } from '../chart/raman'
import type { RamanColumns } from '../chart/ramanData'
import {
  RAMAN_INITIAL_CHOICES,
  RAMAN_INITIAL_VALUES,
  type RamanBaseline,
  type RamanChoices,
  type RamanFieldId,
  type RamanShape,
} from '../chart/ramanOptions'
import { defaultConfig, type ChartConfig } from '../chart/types'
import type { XrdOutcome } from '../chart/xrd'
import type { XrdColumns } from '../chart/xrdData'
import { INITIAL_VALUES, type BaselineMethod, type FieldId } from '../chart/xrdOptions'
import type { Json } from './api'

// The version of the saved settings; raised when their shape changes.
export const SETTINGS_VERSION = 1

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number')
}

// Typed values, with the defaults for every key that is missing or not text.
export function restoreValues<K extends string>(
  saved: unknown,
  defaults: Record<K, string>,
): Record<K, string> {
  const values = { ...defaults }
  if (!isRecord(saved)) return values
  for (const key of Object.keys(defaults) as K[]) {
    const value = saved[key]
    if (typeof value === 'string') values[key] = value
  }
  return values
}

export function restoreChoice<T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback
}

// The chosen columns, when each of them is a number column of the file.
export function restoreColumns<K extends string>(
  saved: unknown,
  dataset: Dataset,
  keys: readonly K[],
): Record<K, string> | null {
  if (!isRecord(saved)) return null
  const numeric = new Set(
    dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name),
  )
  const columns = {} as Record<K, string>
  for (const key of keys) {
    const name = saved[key]
    if (typeof name !== 'string' || !numeric.has(name)) return null
    columns[key] = name
  }
  return columns
}

// The chart as it was saved, on top of the default chart of the file.
export function restoreChartConfig(saved: unknown, dataset: Dataset): ChartConfig {
  const base = defaultConfig(dataset)
  if (!isRecord(saved)) return base
  const merged: Record<string, unknown> = { ...base }
  for (const [key, fallback] of Object.entries(base)) {
    const value = saved[key]
    const sameKind =
      fallback === null || value === null
        ? key === 'restColor' && (value === null || typeof value === 'string')
        : Array.isArray(fallback)
          ? Array.isArray(value)
          : typeof value === typeof fallback
    if (value !== undefined && sameKind) merged[key] = value
  }
  if (isRecord(saved.magnifier)) merged.magnifier = { ...base.magnifier, ...saved.magnifier }
  const config = merged as unknown as ChartConfig
  const names = new Set(dataset.columns.map((column) => column.name))
  const numeric = new Set(
    dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name),
  )
  if (!names.has(config.xColumn)) config.xColumn = base.xColumn
  config.yColumns = config.yColumns.filter((name) => typeof name === 'string' && numeric.has(name))
  config.ranges = config.ranges.filter(isRecord) as ChartConfig['ranges']
  return config
}

export function chartSettings(config: ChartConfig, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, config }
}

// XRD.

export interface XrdState {
  columns: XrdColumns | null
  baseline: BaselineMethod
  values: Record<FieldId, string>
}

export interface XrdSavedResult {
  outcome: XrdOutcome
  identification: XrdIdentifyResult | null
}

const XRD_BASELINES: readonly BaselineMethod[] = ['snip', 'none']
const XRD_COLUMN_KEYS = ['angle', 'intensity'] as const

export function xrdSettings(state: XrdState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreXrdSettings(saved: Json | null, dataset: Dataset | null): XrdState {
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, XRD_COLUMN_KEYS) : null,
    baseline: restoreChoice(saved?.baseline, XRD_BASELINES, 'snip'),
    values: restoreValues(saved?.values, INITIAL_VALUES),
  }
}

export function restoreXrdResult(saved: Json | null): XrdSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (!isNumberArray(result.two_theta) || !Array.isArray(result.peaks)) return null
  const identification = saved?.identification
  return {
    outcome: outcome as unknown as XrdOutcome,
    identification:
      isRecord(identification) && Array.isArray(identification.phases)
        ? (identification as unknown as XrdIdentifyResult)
        : null,
  }
}

// Raman.

export interface RamanState {
  columns: RamanColumns | null
  choices: RamanChoices
  values: Record<RamanFieldId, string>
}

export interface RamanSavedResult {
  outcome: RamanOutcome
  identification: RamanIdentifyResult | null
}

const RAMAN_BASELINES: readonly RamanBaseline[] = ['arpls', 'snip', 'none']
const RAMAN_SHAPES: readonly RamanShape[] = ['lorentzian', 'none']
const RAMAN_COLUMN_KEYS = ['shift', 'intensity'] as const

export function ramanSettings(state: RamanState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreRamanSettings(saved: Json | null, dataset: Dataset | null): RamanState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, RAMAN_COLUMN_KEYS) : null,
    choices: {
      baseline: restoreChoice(choices.baseline, RAMAN_BASELINES, RAMAN_INITIAL_CHOICES.baseline),
      despike:
        typeof choices.despike === 'boolean' ? choices.despike : RAMAN_INITIAL_CHOICES.despike,
      shape: restoreChoice(choices.shape, RAMAN_SHAPES, RAMAN_INITIAL_CHOICES.shape),
    },
    values: restoreValues(saved?.values, RAMAN_INITIAL_VALUES),
  }
}

export function restoreRamanResult(saved: Json | null): RamanSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (!isNumberArray(result.shift) || !Array.isArray(result.peaks)) return null
  const identification = saved?.identification
  return {
    outcome: outcome as unknown as RamanOutcome,
    identification:
      isRecord(identification) && Array.isArray(identification.materials)
        ? (identification as unknown as RamanIdentifyResult)
        : null,
  }
}

// FTIR.

export interface FtirState {
  columns: FtirColumns | null
  choices: FtirChoices
  values: Record<FtirFieldId, string>
}

// FTIR names its groups in the analysis itself, so it has nothing to identify afterwards.
export interface FtirSavedResult {
  outcome: FtirOutcome
  identification: null
}

const FTIR_COLUMN_KEYS = ['wavenumber', 'intensity'] as const
export const FTIR_Y_KINDS: readonly FtirYKind[] = [
  'transmittance_percent',
  'transmittance',
  'absorbance',
]
const FTIR_BASELINES: readonly FtirBaseline[] = ['rubberband', 'arpls', 'none']

export function ftirSettings(state: FtirState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreFtirSettings(saved: Json | null, dataset: Dataset | null): FtirState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, FTIR_COLUMN_KEYS) : null,
    choices: {
      yKind: restoreChoice(choices.yKind, FTIR_Y_KINDS, FTIR_INITIAL_CHOICES.yKind),
      baseline: restoreChoice(choices.baseline, FTIR_BASELINES, FTIR_INITIAL_CHOICES.baseline),
    },
    values: restoreValues(saved?.values, FTIR_INITIAL_VALUES),
  }
}

export function restoreFtirResult(saved: Json | null): FtirSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    !isNumberArray(result.wavenumber) ||
    !Array.isArray(result.peaks) ||
    !Array.isArray(result.groups) ||
    !FTIR_Y_KINDS.includes(result.y_kind as FtirYKind)
  ) {
    return null
  }
  return { outcome: outcome as unknown as FtirOutcome, identification: null }
}

// UV-Vis.

export interface UvVisState {
  columns: UvVisColumns | null
  choices: UvVisChoices
  values: Record<UvVisFieldId, string>
}

// UV-Vis reads its band gap and concentration in the analysis itself, so it has nothing to
// identify afterwards.
export interface UvVisSavedResult {
  outcome: UvVisOutcome
  identification: null
}

const UVVIS_COLUMN_KEYS = ['wavelength', 'intensity'] as const
export const UVVIS_Y_KINDS: readonly UvVisYKind[] = [
  'absorbance',
  'transmittance_percent',
  'transmittance',
  'reflectance_percent',
  'reflectance',
]
export const UVVIS_TRANSITIONS: readonly UvVisTransition[] = ['direct', 'indirect']

export function uvvisSettings(state: UvVisState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreUvVisSettings(saved: Json | null, dataset: Dataset | null): UvVisState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, UVVIS_COLUMN_KEYS) : null,
    choices: {
      yKind: restoreChoice(choices.yKind, UVVIS_Y_KINDS, UVVIS_INITIAL_CHOICES.yKind),
      transition: restoreChoice(
        choices.transition,
        UVVIS_TRANSITIONS,
        UVVIS_INITIAL_CHOICES.transition,
      ),
    },
    values: restoreValues(saved?.values, UVVIS_INITIAL_VALUES),
  }
}

export function restoreUvVisResult(saved: Json | null): UvVisSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  const tauc = result.tauc
  if (
    !isNumberArray(result.wavelength) ||
    !isNumberArray(result.smoothed) ||
    !Array.isArray(result.peaks) ||
    !UVVIS_Y_KINDS.includes(result.y_kind as UvVisYKind) ||
    !isRecord(tauc) ||
    !isNumberArray(tauc.energy) ||
    !isNumberArray(tauc.values)
  ) {
    return null
  }
  return { outcome: outcome as unknown as UvVisOutcome, identification: null }
}

// Photoluminescence.

export interface PlState {
  columns: PlColumns | null
  choices: PlChoices
  values: Record<PlFieldId, string>
}

// PL names its bands in the analysis itself, so it has nothing to identify afterwards.
export interface PlSavedResult {
  outcome: PlOutcome
  identification: null
}

const PL_COLUMN_KEYS = ['wavelength', 'intensity'] as const
const PL_BASELINES: readonly PlBaseline[] = ['offset', 'arpls', 'none']
const PL_SHAPES: readonly PlShape[] = ['gaussian', 'lorentzian', 'none']
const PL_AXES: readonly PlAxis[] = ['energy', 'wavelength']

export function plSettings(state: PlState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restorePlSettings(saved: Json | null, dataset: Dataset | null): PlState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, PL_COLUMN_KEYS) : null,
    choices: {
      despike: typeof choices.despike === 'boolean' ? choices.despike : PL_INITIAL_CHOICES.despike,
      baseline: restoreChoice(choices.baseline, PL_BASELINES, PL_INITIAL_CHOICES.baseline),
      shape: restoreChoice(choices.shape, PL_SHAPES, PL_INITIAL_CHOICES.shape),
      axis: restoreChoice(choices.axis, PL_AXES, PL_INITIAL_CHOICES.axis),
    },
    values: restoreValues(saved?.values, PL_INITIAL_VALUES),
  }
}

export function restorePlResult(saved: Json | null): PlSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    !isNumberArray(result.wavelength) ||
    !isNumberArray(result.corrected) ||
    !isNumberArray(result.energy) ||
    !Array.isArray(result.bands) ||
    !Array.isArray(result.components) ||
    !Array.isArray(result.excluded)
  ) {
    return null
  }
  return { outcome: outcome as unknown as PlOutcome, identification: null }
}

// X-ray photoelectron spectroscopy.

export interface XpsState {
  columns: XpsColumns | null
  choices: XpsChoices
  values: Record<XpsFieldId, string>
}

// XPS names its elements and states in the analysis itself, so it has nothing to identify
// afterwards.
export interface XpsSavedResult {
  outcome: XpsOutcome
  identification: null
}

const XPS_COLUMN_KEYS = ['energy', 'intensity'] as const
const XPS_MODES: readonly XpsMode[] = ['survey', 'region']
const XPS_SOURCES: readonly XpsSource[] = ['al', 'mg']
const XPS_AXES: readonly XpsAxis[] = ['binding', 'kinetic']
const XPS_CHARGES: readonly XpsCharge[] = ['auto', 'manual', 'none']
const XPS_BACKGROUNDS: readonly XpsBackground[] = ['shirley', 'linear', 'none']

export function xpsSettings(state: XpsState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreXpsSettings(saved: Json | null, dataset: Dataset | null): XpsState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, XPS_COLUMN_KEYS) : null,
    choices: {
      mode: restoreChoice(choices.mode, XPS_MODES, XPS_INITIAL_CHOICES.mode),
      source: restoreChoice(choices.source, XPS_SOURCES, XPS_INITIAL_CHOICES.source),
      axis: restoreChoice(choices.axis, XPS_AXES, XPS_INITIAL_CHOICES.axis),
      charge: restoreChoice(choices.charge, XPS_CHARGES, XPS_INITIAL_CHOICES.charge),
      background: restoreChoice(
        choices.background,
        XPS_BACKGROUNDS,
        XPS_INITIAL_CHOICES.background,
      ),
    },
    values: restoreValues(saved?.values, XPS_INITIAL_VALUES),
  }
}

export function restoreXpsResult(saved: Json | null): XpsSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    !XPS_MODES.includes(result.mode as XpsMode) ||
    !isNumberArray(result.energy) ||
    !isNumberArray(result.intensity) ||
    !isNumberArray(result.background) ||
    !Array.isArray(result.peaks) ||
    !Array.isArray(result.elements) ||
    !Array.isArray(result.bands) ||
    !Array.isArray(result.components)
  ) {
    return null
  }
  return { outcome: outcome as unknown as XpsOutcome, identification: null }
}

// Energy-dispersive X-ray spectroscopy.

export interface EdsState {
  columns: EdsColumns | null
  choices: EdsChoices
  values: Record<EdsFieldId, string>
}

// EDS names its elements in the analysis itself, so it has nothing to identify afterwards.
export interface EdsSavedResult {
  outcome: EdsOutcome
  identification: null
}

const EDS_COLUMN_KEYS = ['energy', 'intensity'] as const
const EDS_UNITS: readonly EdsUnit[] = ['kev', 'ev']
const EDS_CALIBRATIONS: readonly EdsChoices['calibration'][] = ['auto', 'keep']

export function edsSettings(state: EdsState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreEdsSettings(saved: Json | null, dataset: Dataset | null): EdsState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, EDS_COLUMN_KEYS) : null,
    choices: {
      unit: restoreChoice(choices.unit, EDS_UNITS, EDS_INITIAL_CHOICES.unit),
      calibration: restoreChoice(
        choices.calibration,
        EDS_CALIBRATIONS,
        EDS_INITIAL_CHOICES.calibration,
      ),
    },
    values: restoreValues(saved?.values, EDS_INITIAL_VALUES),
  }
}

export function restoreEdsResult(saved: Json | null): EdsSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    !isNumberArray(result.energy) ||
    !isNumberArray(result.counts) ||
    !isNumberArray(result.background) ||
    !isNumberArray(result.fit) ||
    !Array.isArray(result.peaks) ||
    !Array.isArray(result.elements)
  ) {
    return null
  }
  return { outcome: outcome as unknown as EdsOutcome, identification: null }
}

// X-ray absorption spectroscopy.

export interface XasState {
  columns: XasColumns | null
  choices: XasChoices
  values: Record<XasFieldId, string>
}

// XAS names its edge in the analysis itself, so it has nothing to identify afterwards.
export interface XasSavedResult {
  outcome: XasOutcome
  identification: null
}

const XAS_COLUMN_KEYS = ['energy', 'intensity'] as const
const XAS_UNITS: readonly XasUnit[] = ['ev', 'kev']
const XAS_WEIGHTS: readonly XasWeight[] = ['1', '2', '3']
const XAS_ORDERS: readonly XasOrder[] = ['auto', '0', '1', '2']

export function xasSettings(state: XasState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreXasSettings(saved: Json | null, dataset: Dataset | null): XasState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, XAS_COLUMN_KEYS) : null,
    choices: {
      unit: restoreChoice(choices.unit, XAS_UNITS, XAS_INITIAL_CHOICES.unit),
      kweight: restoreChoice(choices.kweight, XAS_WEIGHTS, XAS_INITIAL_CHOICES.kweight),
      order: restoreChoice(choices.order, XAS_ORDERS, XAS_INITIAL_CHOICES.order),
    },
    values: restoreValues(saved?.values, XAS_INITIAL_VALUES),
  }
}

export function restoreXasResult(saved: Json | null): XasSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    typeof result.e0 !== 'number' ||
    !isNumberArray(result.energy) ||
    !isNumberArray(result.mu) ||
    !isNumberArray(result.flattened) ||
    !isNumberArray(result.k) ||
    !isNumberArray(result.r) ||
    !Array.isArray(result.edges) ||
    !Array.isArray(result.peaks)
  ) {
    return null
  }
  return { outcome: outcome as unknown as XasOutcome, identification: null }
}

// Nuclear magnetic resonance.

export interface NmrState {
  columns: NmrColumns | null
  choices: NmrChoices
  values: Record<NmrFieldId, string>
}

// NMR has nothing to identify after its analysis.
export interface NmrSavedResult {
  outcome: NmrOutcome
  identification: null
}

const NMR_COLUMN_KEYS = ['shift', 'intensity'] as const
const NMR_NUCLEI: readonly NmrNucleus[] = ['1h', '13c', '19f', '31p']
const NMR_UNITS: readonly NmrUnit[] = ['ppm', 'hz']
const NMR_REFERENCES: readonly NmrReference[] = ['solvent', 'standard', 'none']
const NMR_BASELINES: readonly NmrBaseline[] = ['auto', 'none']
const NMR_SOLVENT_CODES: readonly NmrSolvent[] = NMR_SOLVENTS

export function nmrSettings(state: NmrState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreNmrSettings(saved: Json | null, dataset: Dataset | null): NmrState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, NMR_COLUMN_KEYS) : null,
    choices: {
      nucleus: restoreChoice(choices.nucleus, NMR_NUCLEI, NMR_INITIAL_CHOICES.nucleus),
      unit: restoreChoice(choices.unit, NMR_UNITS, NMR_INITIAL_CHOICES.unit),
      solvent: restoreChoice(choices.solvent, NMR_SOLVENT_CODES, NMR_INITIAL_CHOICES.solvent),
      reference: restoreChoice(choices.reference, NMR_REFERENCES, NMR_INITIAL_CHOICES.reference),
      baseline: restoreChoice(choices.baseline, NMR_BASELINES, NMR_INITIAL_CHOICES.baseline),
    },
    values: restoreValues(saved?.values, NMR_INITIAL_VALUES),
  }
}

export function restoreNmrResult(saved: Json | null): NmrSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    typeof result.data_line !== 'string' ||
    typeof result.frequency !== 'number' ||
    !isNumberArray(result.shift) ||
    !isNumberArray(result.intensity) ||
    !isNumberArray(result.baseline) ||
    !Array.isArray(result.signals) ||
    !Array.isArray(result.lines)
  ) {
    return null
  }
  return { outcome: outcome as unknown as NmrOutcome, identification: null }
}

// Mass spectrometry.

export interface MsState {
  columns: MsColumns | null
  choices: MsChoices
  values: Record<MsFieldId, string>
}

// MS has nothing to identify after its analysis.
export interface MsSavedResult {
  outcome: MsOutcome
  identification: null
}

const MS_COLUMN_KEYS = ['mz', 'intensity'] as const
const MS_POLARITIES: readonly MsPolarity[] = ['positive', 'negative']
const MS_MODES: readonly MsMode[] = ['auto', 'profile', 'centroid']
const MS_UNITS: readonly MsToleranceUnit[] = ['ppm', 'da']

export function msSettings(state: MsState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreMsSettings(saved: Json | null, dataset: Dataset | null): MsState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, MS_COLUMN_KEYS) : null,
    choices: {
      polarity: restoreChoice(choices.polarity, MS_POLARITIES, MS_INITIAL_CHOICES.polarity),
      mode: restoreChoice(choices.mode, MS_MODES, MS_INITIAL_CHOICES.mode),
      unit: restoreChoice(choices.unit, MS_UNITS, MS_INITIAL_CHOICES.unit),
    },
    values: restoreValues(saved?.values, MS_INITIAL_VALUES),
  }
}

export function restoreMsResult(saved: Json | null): MsSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (
    typeof result.base_mz !== 'number' ||
    (result.mode !== 'profile' && result.mode !== 'centroid') ||
    !isNumberArray(result.mz) ||
    !isNumberArray(result.intensity) ||
    !Array.isArray(result.peaks) ||
    !Array.isArray(result.clusters) ||
    !Array.isArray(result.neutral_masses)
  ) {
    return null
  }
  return { outcome: outcome as unknown as MsOutcome, identification: null }
}

// Thermal analysis (TGA and DSC).

export interface ThermalState {
  columns: ThermalColumns | null
  choices: ThermalChoices
  values: Record<ThermalFieldId, string>
}

// Thermal analysis names its species in the analysis itself, so it has nothing to identify
// afterwards.
export interface ThermalSavedResult {
  outcome: ThermalOutcome
  identification: null
}

const THERMAL_COLUMN_KEYS = ['temperature', 'intensity'] as const
const THERMAL_MODES: readonly ThermalMode[] = ['tga', 'dsc']
const TEMPERATURE_UNITS: readonly TemperatureUnit[] = ['c', 'k']
const MASS_UNITS: readonly TgaMassUnit[] = ['percent', 'mg']
const FLOW_UNITS: readonly DscHeatFlowUnit[] = ['w_g', 'mw_mg', 'mw']
const ENDO_WAYS: readonly DscEndo[] = ['down', 'up']

export function thermalSettings(state: ThermalState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreThermalSettings(saved: Json | null, dataset: Dataset | null): ThermalState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  const initial = THERMAL_INITIAL_CHOICES
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, THERMAL_COLUMN_KEYS) : null,
    choices: {
      mode: restoreChoice(choices.mode, THERMAL_MODES, initial.mode),
      temperatureUnit: restoreChoice(
        choices.temperatureUnit,
        TEMPERATURE_UNITS,
        initial.temperatureUnit,
      ),
      massUnit: restoreChoice(choices.massUnit, MASS_UNITS, initial.massUnit),
      flowUnit: restoreChoice(choices.flowUnit, FLOW_UNITS, initial.flowUnit),
      endo: restoreChoice(choices.endo, ENDO_WAYS, initial.endo),
    },
    values: restoreValues(saved?.values, THERMAL_INITIAL_VALUES),
  }
}

export function restoreThermalResult(saved: Json | null): ThermalSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  if (!isNumberArray(result.temperature)) return null
  const tga = result.tga
  const dsc = result.dsc
  const tgaFits =
    result.mode === 'tga' &&
    isRecord(tga) &&
    isNumberArray(tga.mass) &&
    isNumberArray(tga.dtg) &&
    typeof tga.residue === 'number' &&
    Array.isArray(tga.steps)
  const dscFits =
    result.mode === 'dsc' &&
    isRecord(dsc) &&
    isNumberArray(dsc.heat_flow) &&
    typeof dsc.heating_rate === 'number' &&
    Array.isArray(dsc.peaks)
  if (!tgaFits && !dscFits) return null
  return { outcome: outcome as unknown as ThermalOutcome, identification: null }
}

// Temperature-programmed reduction and desorption (TPR and TPD).

export interface TpdrState {
  columns: TpdrColumns | null
  choices: TpdrChoices
  values: Record<TpdrFieldId, string>
}

// TPD and TPR have nothing to identify afterwards.
export interface TpdrSavedResult {
  outcome: TpdrOutcome
  identification: null
}

const TPDR_COLUMN_KEYS = ['temperature', 'intensity'] as const
const TPDR_MODES: readonly TpdrMode[] = ['tpr', 'tpd']
const TPDR_BASELINES: readonly TpdrBaseline[] = ['linear', 'none']
const TPDR_SHAPES: readonly TpdrShape[] = ['gaussian', 'lorentzian']
const YES_OR_NO: readonly YesNo[] = ['yes', 'no']

export function tpdrSettings(state: TpdrState, header: boolean): Json {
  return { version: SETTINGS_VERSION, header, ...state }
}

export function restoreTpdrSettings(saved: Json | null, dataset: Dataset | null): TpdrState {
  const choices = isRecord(saved?.choices) ? saved.choices : {}
  const initial = TPDR_INITIAL_CHOICES
  return {
    columns: dataset ? restoreColumns(saved?.columns, dataset, TPDR_COLUMN_KEYS) : null,
    choices: {
      mode: restoreChoice(choices.mode, TPDR_MODES, initial.mode),
      temperatureUnit: restoreChoice(
        choices.temperatureUnit,
        TEMPERATURE_UNITS,
        initial.temperatureUnit,
      ),
      baseline: restoreChoice(choices.baseline, TPDR_BASELINES, initial.baseline),
      shape: restoreChoice(choices.shape, TPDR_SHAPES, initial.shape),
      invert: restoreChoice(choices.invert, YES_OR_NO, initial.invert),
      shoulders: restoreChoice(choices.shoulders, YES_OR_NO, initial.shoulders),
    },
    values: restoreValues(saved?.values, TPDR_INITIAL_VALUES),
  }
}

export function restoreTpdrResult(saved: Json | null): TpdrSavedResult | null {
  const outcome = saved?.outcome
  if (!isRecord(outcome) || !isRecord(outcome.result) || !isNumberArray(outcome.raw)) return null
  const result = outcome.result
  const fits =
    (result.mode === 'tpr' || result.mode === 'tpd') &&
    isNumberArray(result.temperature) &&
    isNumberArray(result.signal) &&
    isNumberArray(result.baseline) &&
    isNumberArray(result.range_temperature) &&
    isNumberArray(result.corrected) &&
    Array.isArray(result.peaks) &&
    Array.isArray(result.components) &&
    typeof result.total_area_time === 'number'
  if (!fits) return null
  return { outcome: outcome as unknown as TpdrOutcome, identification: null }
}
