export type ColumnKind = 'numeric' | 'datetime' | 'boolean' | 'text'

export interface ColumnInfo {
  name: string
  kind: ColumnKind
  missing: number
}

// A statistic is null when it cannot be worked out, for example with a single value.
export interface NumericStats {
  count: number
  mean: number | null
  std: number | null
  min: number | null
  q25: number | null
  median: number | null
  q75: number | null
  max: number | null
}

export interface TopValue {
  value: string
  count: number
}

export interface ColumnSummary extends ColumnInfo {
  unique: number
  numeric: NumericStats | null
  top_values: TopValue[]
}

export interface Correlation {
  columns: string[]
  matrix: (number | null)[][]
}

export interface AnalysisSummary {
  rows: number
  columns: ColumnSummary[]
  correlation: Correlation | null
}

export interface Dataset {
  filename: string
  rows: number
  columns: ColumnInfo[]
  data: Record<string, unknown>[]
  // The statistics of the whole table, sent along with the parsed file.
  summary?: AnalysisSummary | null
}

export class ApiError extends Error {
  readonly status: number
  // What kind of refusal it was, for the endpoints that say so: "storage_full" and the like.
  readonly code: string | null

  constructor(message: string, status: number, code: string | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

interface Detail {
  message: string
  code: string | null
}

// The server's explanation of a refusal: a plain text, or {"code": ..., "message": ...}.
async function readError(response: Response): Promise<Detail | undefined> {
  try {
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('detail' in body)) return undefined
    const { detail } = body
    if (typeof detail === 'string') return { message: detail, code: null }
    if (
      typeof detail === 'object' &&
      detail !== null &&
      'message' in detail &&
      typeof detail.message === 'string'
    ) {
      const code = 'code' in detail && typeof detail.code === 'string' ? detail.code : null
      return { message: detail.message, code }
    }
  } catch {
    // The body was not JSON, so the caller falls back to the status code.
  }
  return undefined
}

// The error to throw for an answer that is not OK.
export async function apiError(response: Response): Promise<ApiError> {
  const detail = await readError(response)
  return new ApiError(
    detail?.message ?? `Request failed with status ${response.status}`,
    response.status,
    detail?.code ?? null,
  )
}

export async function parseDataset(file: File, header = true): Promise<Dataset> {
  const body = new FormData()
  body.append('file', file)
  body.append('header', String(header))

  const response = await fetch('/api/v1/datasets/parse', { method: 'POST', body })
  if (!response.ok) throw await apiError(response)
  return (await response.json()) as Dataset
}

export interface XrdOptions {
  wavelength: number
  smoothing_window: number
  baseline_method: 'none' | 'snip'
  baseline_window: number
  min_prominence: number
  min_distance: number
  shape_factor: number
  instrument_broadening: number
}

export interface XrdPeak {
  position: number
  d_spacing: number
  height: number
  relative_intensity: number
  fwhm: number
  crystallite_size: number | null
}

export interface XrdResult {
  two_theta: number[]
  smoothed: number[]
  baseline: number[]
  corrected: number[]
  peaks: XrdPeak[]
}

export async function analyzeXrd(
  twoTheta: number[],
  intensity: number[],
  options: XrdOptions,
): Promise<XrdResult> {
  const response = await fetch('/api/v1/xrd/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ two_theta: twoTheta, intensity, ...options }),
  })
  if (!response.ok) throw await apiError(response)
  return (await response.json()) as XrdResult
}

export interface XrdPeakMatch {
  peak_index: number
  hkl: number[][]
  reference_two_theta: number
  difference: number
}

export interface XrdPhaseMatch {
  name: string
  formula: string
  space_group: string
  score: number
  matches: XrdPeakMatch[]
  missing: number
}

export interface XrdAssignment {
  peak_index: number
  phase_index: number
  hkl: number[][]
}

export interface XrdIdentifyResult {
  phases: XrdPhaseMatch[]
  assignments: XrdAssignment[]
}

export async function identifyXrd(
  peaks: XrdPeak[],
  wavelength: number,
  range: [number, number],
  tolerance: number,
): Promise<XrdIdentifyResult> {
  const clamp = (value: number) => Math.min(100, Math.max(0, value))
  const response = await fetch('/api/v1/xrd/identify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      peaks: peaks.map((peak) => ({
        position: peak.position,
        relative_intensity: clamp(peak.relative_intensity),
      })),
      wavelength,
      two_theta_min: range[0],
      two_theta_max: range[1],
      tolerance,
    }),
  })
  if (!response.ok) throw await apiError(response)
  return (await response.json()) as XrdIdentifyResult
}

export interface RamanOptions {
  laser_wavelength: number
  despike: boolean
  despike_threshold: number
  smoothing_window: number
  baseline_method: 'none' | 'arpls' | 'snip'
  baseline_smoothness: number
  baseline_window: number
  min_prominence: number
  min_distance: number
  peak_shape: 'none' | 'lorentzian'
}

export interface RamanPeak {
  position: number
  height: number
  relative_intensity: number
  fwhm: number
  area: number
  // Whether position, height and width come from fitting a band shape.
  fitted: boolean
}

export interface CarbonBands {
  d_position: number
  g_position: number
  d_fwhm: number
  g_fwhm: number
  id_ig: number
  ad_ag: number
  la: number | null
  two_d_position: number | null
  i2d_ig: number | null
}

export interface RamanResult {
  shift: number[]
  despiked: number[]
  spikes: number
  smoothed: number[]
  baseline: number[]
  corrected: number[]
  fit: number[] | null
  peaks: RamanPeak[]
  carbon: CarbonBands | null
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

// Sends JSON (when there is a body) and reads the JSON answer. An answer without a body
// (status 204) gives undefined. The session cookie goes along by itself, since the page and the
// API share one address.
export async function sendJson<T>(method: Method, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw await apiError(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return sendJson<T>('POST', url, body)
}

export function analyzeRaman(
  shift: number[],
  intensity: number[],
  options: RamanOptions,
): Promise<RamanResult> {
  return postJson<RamanResult>('/api/v1/raman/analyze', { shift, intensity, ...options })
}

export interface RamanBandMatch {
  peak_index: number
  reference_shift: number
  difference: number
}

export interface RamanMaterialMatch {
  name: string
  formula: string
  score: number
  matches: RamanBandMatch[]
  missing: number
}

export interface RamanAssignment {
  peak_index: number
  material_index: number
}

export interface RamanIdentifyResult {
  materials: RamanMaterialMatch[]
  assignments: RamanAssignment[]
}

export function identifyRaman(
  peaks: RamanPeak[],
  range: [number, number],
  tolerance: number,
): Promise<RamanIdentifyResult> {
  const clamp = (value: number) => Math.min(100, Math.max(0, value))
  return postJson<RamanIdentifyResult>('/api/v1/raman/identify', {
    peaks: peaks.map((peak) => ({
      position: peak.position,
      relative_intensity: clamp(peak.relative_intensity),
    })),
    shift_min: range[0],
    shift_max: range[1],
    tolerance,
  })
}

// FTIR -------------------------------------------------------------------------------------------

export type FtirYKind = 'transmittance_percent' | 'transmittance' | 'absorbance'

export interface FtirOptions {
  y_kind: FtirYKind
  smoothing_window: number
  baseline_method: 'none' | 'rubberband' | 'arpls'
  baseline_smoothness: number
  min_prominence: number
  min_distance: number
  // How far outside a group's range, in cm⁻¹, a peak may lie and still be offered that group.
  tolerance: number
}

export interface FtirGroup {
  id: string
  bond: string
  name_en: string
  name_fa: string
  low: number
  high: number
  strength: 'strong' | 'medium' | 'weak'
  shape: 'sharp' | 'medium' | 'broad' | 'very broad'
  kind: 'organic' | 'inorganic' | 'surface' | 'atmosphere'
}

export interface FtirPeak {
  position: number
  // Absorbance above the baseline.
  height: number
  relative_intensity: number
  fwhm: number
  // The transmittance read at the peak, in percent, when the data was transmittance.
  transmittance: number | null
  // The groups that could explain the peak, most likely first.
  groups: string[]
}

export interface FtirResult {
  // What the intensity was read as, so the data can be shown again in its own unit.
  y_kind: FtirYKind
  wavenumber: number[]
  absorbance: number[]
  smoothed: number[]
  baseline: number[]
  corrected: number[]
  clipped: number
  peaks: FtirPeak[]
  groups: FtirGroup[]
}

export function analyzeFtir(
  wavenumber: number[],
  intensity: number[],
  options: FtirOptions,
): Promise<FtirResult> {
  return postJson<FtirResult>('/api/v1/ftir/analyze', { wavenumber, intensity, ...options })
}

// UV-Vis ----------------------------------------------------------------------------------------

export type UvVisYKind =
  'absorbance' | 'transmittance_percent' | 'transmittance' | 'reflectance_percent' | 'reflectance'

export type UvVisTransition = 'direct' | 'indirect'

export interface UvVisOptions {
  y_kind: UvVisYKind
  smoothing_window: number
  min_prominence: number
  min_distance: number
  transition: UvVisTransition
  // The photon energies (eV) between which the Tauc line is fitted; found automatically when null.
  fit_low: number | null
  fit_high: number | null
  // Beer–Lambert: the molar absorption coefficient (L mol⁻¹ cm⁻¹) and the path length (cm).
  epsilon: number | null
  path_length: number
  // Where the concentration is worked out (nm); the tallest peak when null.
  concentration_wavelength: number | null
}

export interface UvVisPeak {
  // In nm, and its photon energy in eV.
  position: number
  energy: number
  height: number
  relative_intensity: number
  fwhm: number
}

export interface TaucFit {
  low: number
  high: number
  points: number
  slope: number
  intercept: number
  r_squared: number
  band_gap: number
  edge_wavelength: number
  automatic: boolean
}

// A line through the absorption below the edge, and the band gap where the Tauc line meets it.
export interface TaucBaseline {
  low: number
  high: number
  slope: number
  intercept: number
  band_gap: number
}

export interface TaucResult {
  transition: UvVisTransition
  exponent: number
  // From low to high energy (eV), and (F hν)^exponent scaled so the largest is 1.
  energy: number[]
  values: number[]
  fit: TaucFit | null
  baseline: TaucBaseline | null
}

export interface BeerLambert {
  wavelength: number
  absorbance: number
  epsilon: number
  path_length: number
  // In mol L⁻¹.
  concentration: number
}

export interface UvVisResult {
  y_kind: UvVisYKind
  // Absorbance, or the Kubelka–Munk function F(R) of a reflectance.
  quantity: 'absorbance' | 'kubelka_munk'
  wavelength: number[]
  values: number[]
  smoothed: number[]
  clipped: number
  peaks: UvVisPeak[]
  tauc: TaucResult
  beer_lambert: BeerLambert | null
}

export function analyzeUvVis(
  wavelength: number[],
  intensity: number[],
  options: UvVisOptions,
): Promise<UvVisResult> {
  return postJson<UvVisResult>('/api/v1/uvvis/analyze', { wavelength, intensity, ...options })
}

// Photoluminescence ---------------------------------------------------------------------------

export type PlShape = 'gaussian' | 'lorentzian' | 'none'
export type PlAxis = 'energy' | 'wavelength'

export interface PlOptions {
  despike: boolean
  despike_threshold: number
  smoothing_window: number
  baseline_method: 'none' | 'offset' | 'arpls'
  baseline_smoothness: number
  min_prominence: number
  min_distance: number
  band_shape: PlShape
  // The axis the bands are fitted on: photon energy (after the Jacobian conversion) or wavelength.
  fit_axis: PlAxis
  // The excitation wavelength (nm): its scattered line and second order are named, not fitted.
  excitation_wavelength: number | null
}

export interface PlBand {
  // In nm and in eV.
  position: number
  energy: number
  height: number
  relative_intensity: number
  // Full width at half height in nm and in eV.
  fwhm: number
  fwhm_energy: number
  area: number
  area_percent: number
  fitted: boolean
  // Light that is not emission.
  artifact: 'excitation' | 'second_order' | null
}

export interface PlResult {
  wavelength: number[]
  despiked: number[]
  spikes: number
  smoothed: number[]
  baseline: number[]
  corrected: number[]
  // The corrected spectrum per eV, from low to high energy.
  energy: number[]
  energy_intensity: number[]
  fit_axis: PlAxis
  band_shape: PlShape
  // The fitted bands, summed and one by one, on each axis; empty when nothing was fitted.
  fit: number[]
  components: number[][]
  fit_energy: number[]
  components_energy: number[][]
  r_squared: number | null
  bands: PlBand[]
  integrated: number
  excluded: number[][]
}

export function analyzePl(
  wavelength: number[],
  intensity: number[],
  options: PlOptions,
): Promise<PlResult> {
  return postJson<PlResult>('/api/v1/pl/analyze', { wavelength, intensity, ...options })
}

// X-ray photoelectron spectroscopy ------------------------------------------------------------

export type XpsMode = 'survey' | 'region'
export type XpsSource = 'al' | 'mg'
export type XpsAxis = 'binding' | 'kinetic'
export type XpsCharge = 'auto' | 'manual' | 'none'
export type XpsBackground = 'shirley' | 'linear' | 'none'

export interface XpsOptions {
  energy_axis: XpsAxis
  source: XpsSource
  mode: XpsMode
  // "auto" moves the C 1s peak found to 284.8 eV; "manual" moves c1s_measured there.
  charge_reference: XpsCharge
  c1s_measured: number | null
  smoothing_window: number
  background: XpsBackground
  min_prominence: number
  // Survey: how far (eV) outside a line's usual range a peak may lie.
  tolerance: number
  // Survey: the elements to quantify instead of those found.
  elements: string[] | null
  // Survey: the power of the kinetic energy in each sensitivity; 0 keeps Scofield's factors.
  ke_exponent: number
  // Region: the Lorentzian share (%) of the GL product shape.
  lorentzian_percent: number
  // Region: where the components start (eV); null finds them.
  positions: number[] | null
  state_tolerance: number
}

export interface XpsLineMatch {
  line: string
  main: string
  be: number
  observed: number | null
}

export interface XpsElement {
  symbol: string
  line: string
  main: string
  rsf: number
  sensitivity: number
  window: number[]
  area: number
  atomic_percent: number
  // [binding energy, intensity] pairs under the window.
  background: number[][]
  lines: XpsLineMatch[]
  // False when asked for rather than found.
  found: boolean
  overlaps: string[]
}

export interface XpsPeak {
  position: number
  height: number
  fwhm: number
  label: string | null
}

export interface XpsState {
  element: string
  line: string
  label: string
  kind: 'element' | 'compound' | 'group'
  be: number
  low: number
  high: number
  delta: number
}

export interface XpsComponent {
  center: number
  height: number
  fwhm: number
  area: number
  area_percent: number
  states: XpsState[]
}

export interface XpsResult {
  mode: XpsMode
  source: XpsSource
  photon_energy: number
  // Binding energies after the charge correction, rising, and the counts.
  energy: number[]
  intensity: number[]
  smoothed: number[]
  background: number[]
  charge_reference: XpsCharge
  c1s_position: number | null
  shift: number
  peaks: XpsPeak[]
  elements: XpsElement[]
  ke_exponent: number
  // Region: the envelope and each component on top of the background.
  fit: number[]
  components: number[][]
  bands: XpsComponent[]
  r_squared: number | null
  lorentzian_percent: number
  // Region: the core level, as "Ti 2p".
  region: string | null
}

export function analyzeXps(
  energy: number[],
  intensity: number[],
  options: XpsOptions,
): Promise<XpsResult> {
  return postJson<XpsResult>('/api/v1/xps/analyze', { energy, intensity, ...options })
}

// Energy-dispersive X-ray spectroscopy ---------------------------------------------------------

export type EdsUnit = 'kev' | 'ev'
export type EdsFamily = 'K' | 'L' | 'M'

export interface EdsOptions {
  energy_unit: EdsUnit
  // The accelerating voltage of the beam, kV.
  beam_energy: number
  // The detector's FWHM at Mn Kα, eV.
  resolution: number
  // Degrees between the specimen surface and the detector.
  takeoff_angle: number
  smoothing_window: number
  min_prominence: number
  // How far (eV) a peak may lie from a line.
  tolerance: number
  // The elements to quantify instead of those found.
  elements: string[] | null
  // Correct the energy calibration and the resolution from the spectrum's own lines.
  calibrate: boolean
}

export interface EdsElement {
  symbol: string
  family: EdsFamily
  line: string
  energy: number
  counts: number
  error: number
  overvoltage: number
  absorption: number
  weight_percent: number
  atomic_percent: number
  atomic_error: number
  detected: boolean
  // False when asked for rather than found.
  found: boolean
  // The element's fitted lines on top of the background.
  curve: number[]
}

export interface EdsPeak {
  energy: number
  height: number
  fwhm: number
  label: string | null
  // An escape or sum peak of the detector.
  artifact: boolean
}

export interface EdsResult {
  // keV, rising.
  energy: number[]
  counts: number[]
  smoothed: number[]
  background: number[]
  fit: number[]
  r_squared: number | null
  peaks: EdsPeak[]
  elements: EdsElement[]
  beam_energy: number
  resolution: number
  takeoff_angle: number
  // eV, and the gain: true energy = offset / 1000 + gain × energy.
  energy_offset: number
  energy_gain: number
  calibrated: boolean
}

export function analyzeEds(
  energy: number[],
  counts: number[],
  options: EdsOptions,
): Promise<EdsResult> {
  return postJson<EdsResult>('/api/v1/eds/analyze', { energy, counts, ...options })
}

// X-ray absorption spectroscopy ----------------------------------------------------------------

export type XasUnit = 'ev' | 'kev'

export interface XasOptions {
  energy_unit: XasUnit
  // eV; null finds it where mu rises fastest.
  e0: number | null
  // eV from E0.
  pre1: number
  pre2: number
  norm1: number
  norm2: number | null
  normalization_order: number | null
  // Å.
  rbkg: number
  kweight: number
  // Å⁻¹.
  kmin: number
  kmax: number | null
  dk: number
}

export interface XasEdge {
  element: string
  edge: string
  energy: number
  shift: number
}

export interface XasPeak {
  r: number
  magnitude: number
}

export interface XasResult {
  energy: number[]
  mu: number[]
  derivative: number[]
  pre_edge: number[]
  post_edge: number[]
  normalized: number[]
  flattened: number[]
  e0: number
  e0_found: boolean
  edge_step: number
  white_line_energy: number | null
  white_line_height: number | null
  edges: XasEdge[]
  pre1: number
  pre2: number
  norm1: number
  norm2: number
  normalization_order: number
  exafs: boolean
  // [energy, mu0] above E0.
  background: number[][]
  k: number[]
  chi: number[]
  chi_weighted: number[]
  window: number[]
  r: number[]
  chir_magnitude: number[]
  chir_real: number[]
  chir_imaginary: number[]
  peaks: XasPeak[]
  rbkg: number
  kweight: number
  kmin: number
  kmax: number
  dk: number
}

export function analyzeXas(
  energy: number[],
  mu: number[],
  options: XasOptions,
): Promise<XasResult> {
  return postJson<XasResult>('/api/v1/xas/analyze', { energy, mu, ...options })
}

// Nuclear magnetic resonance --------------------------------------------------------------------

export type NmrNucleus = '1h' | '13c' | '19f' | '31p'
export type NmrUnit = 'ppm' | 'hz'
export type NmrSolvent =
  'none' | 'cdcl3' | 'acetone-d6' | 'dmso-d6' | 'c6d6' | 'cd3cn' | 'cd3od' | 'd2o' | 'cd2cl2'
// "standard" is the compound at 0 ppm: TMS, CFCl3 or H3PO4.
export type NmrReference = 'solvent' | 'standard' | 'none'
export type NmrBaseline = 'auto' | 'none'
export type NmrSignalKind = 'sample' | 'solvent' | 'water' | 'standard' | 'satellite'

export interface NmrOptions {
  nucleus: NmrNucleus
  shift_unit: NmrUnit
  // MHz, of the observed nucleus.
  frequency: number
  solvent: NmrSolvent
  reference: NmrReference
  baseline: NmrBaseline
  // Hz.
  max_coupling: number
  // % of the largest signal.
  min_integral: number
  // ppm; null takes the smallest signal as 1, 2 or 3 nuclei.
  integral_reference: number | null
  reference_count: number
  // mM of the internal standard whose signal is the integral reference.
  standard_concentration: number | null
}

export interface NmrLine {
  shift: number
  height: number
  // Hz.
  width: number
  signal: number | null
}

export interface NmrSignal {
  shift: number
  start: number
  end: number
  low: number
  high: number
  multiplicity: string
  // Hz, largest first.
  couplings: number[]
  lines: number
  integral: number
  count: number | null
  rounded: number | null
  // mM of these nuclei.
  concentration: number | null
  kind: NmrSignalKind
}

export interface NmrResult {
  // ppm, rising.
  shift: number[]
  intensity: number[]
  baseline: number[]
  nucleus: NmrNucleus
  frequency: number
  solvent: NmrSolvent
  reference: NmrReference
  reference_expected: number | null
  reference_found: boolean
  offset: number
  noise: number
  lines: NmrLine[]
  // Highest shift first.
  signals: NmrSignal[]
  integral_reference: number | null
  reference_count: number
  auto_count: number | null
  standard_concentration: number | null
  max_coupling: number
  min_integral: number
  data_line: string
}

export function analyzeNmr(
  shift: number[],
  intensity: number[],
  options: NmrOptions,
): Promise<NmrResult> {
  return postJson<NmrResult>('/api/v1/nmr/analyze', { shift, intensity, ...options })
}

// Mass spectrometry -----------------------------------------------------------------------------

export type MsPolarity = 'positive' | 'negative'
export type MsMode = 'auto' | 'profile' | 'centroid'
export type MsToleranceUnit = 'ppm' | 'da'

export interface MsOptions {
  polarity: MsPolarity
  mode: MsMode
  tolerance: number
  tolerance_unit: MsToleranceUnit
  // % of the base peak.
  min_intensity: number
  max_charge: number
  formula: string | null
}

export interface MsPeak {
  mz: number
  intensity: number
  relative: number
  width: number | null
  resolution: number | null
  charge: number | null
  cluster: number | null
}

export interface MsCluster {
  mz: number
  charge: number
  peaks: number
  intensity: number
  halogens: string | null
}

export interface MsIsotopePeak {
  mz: number
  relative: number
  observed_mz: number | null
  observed_relative: number | null
  error_ppm: number | null
}

export interface MsAdduct {
  // "[M+H]+", "[M-H]-", "[M]+." ...
  name: string
  charge: number
  mz: number
  pattern: MsIsotopePeak[]
  found: boolean
  error_ppm: number | null
  // 0 to 1.
  score: number | null
  intensity: number | null
}

export interface MsFormula {
  formula: string
  monoisotopic_mass: number
  average_mass: number
  adducts: MsAdduct[]
  best: number | null
}

export interface MsIon {
  name: string
  mz: number
  intensity: number
}

export interface MsNeutral {
  mass: number
  ions: MsIon[]
}

export interface MsResult {
  mz: number[]
  intensity: number[]
  mode: 'profile' | 'centroid'
  polarity: MsPolarity
  floor: number
  base_mz: number
  base_intensity: number
  peaks: MsPeak[]
  found: number
  clusters: MsCluster[]
  neutral_masses: MsNeutral[]
  formula: MsFormula | null
  tolerance: number
  tolerance_unit: MsToleranceUnit
  min_intensity: number
  max_charge: number
}

export function analyzeMs(
  mz: number[],
  intensity: number[],
  options: MsOptions,
): Promise<MsResult> {
  return postJson<MsResult>('/api/v1/ms/analyze', { mz, intensity, ...options })
}

// Thermal analysis (TGA and DSC) -------------------------------------------------------------------

export type ThermalMode = 'tga' | 'dsc'
export type TemperatureUnit = 'c' | 'k'
export type TgaMassUnit = 'percent' | 'mg'
export type DscHeatFlowUnit = 'w_g' | 'mw_mg' | 'mw'
// Which way endothermic peaks point on the instrument's plot: "down" when exothermic is up.
export type DscEndo = 'down' | 'up'

export interface ThermalOptions {
  mode: ThermalMode
  temperature_unit: TemperatureUnit
  mass_unit: TgaMassUnit
  // degrees.
  smoothing: number
  // % of the start.
  min_step: number
  // g/mol.
  molar_mass: number | null
  heat_flow_unit: DscHeatFlowUnit
  // mg.
  sample_mass: number | null
  // K/min.
  heating_rate: number
  endo: DscEndo
  tg_start: number | null
  tg_end: number | null
  // J/g.
  reference_enthalpy: number | null
  min_enthalpy: number
}

export interface TgaStep {
  start: number
  end: number
  onset: number
  endset: number
  peak: number
  rate: number
  loss: number
  loss_mg: number | null
  molar_loss: number | null
  species: string[]
}

export interface TgaResult {
  mass: number[]
  dtg: number[]
  initial_mass_mg: number | null
  residue: number
  residue_mg: number | null
  residue_molar: number | null
  t5: number | null
  t10: number | null
  t50: number | null
  steps: TgaStep[]
  smoothing: number
  min_step: number
  molar_mass: number | null
}

export interface DscPeak {
  kind: 'endo' | 'exo'
  start: number
  end: number
  onset: number
  peak: number
  endset: number
  height: number
  // J/g: positive for endothermic.
  enthalpy: number
  baseline_start: number
  baseline_end: number
}

export interface DscGlassTransition {
  onset: number
  midpoint: number
  endset: number
  delta_cp: number
  before_slope: number
  before_intercept: number
  after_slope: number
  after_intercept: number
}

export interface DscResult {
  heat_flow: number[]
  peaks: DscPeak[]
  glass_transition: DscGlassTransition | null
  melting_enthalpy: number | null
  cold_crystallization_enthalpy: number | null
  crystallinity: number | null
  heating_rate: number
  sample_mass: number | null
  endo: DscEndo
  reference_enthalpy: number | null
  min_enthalpy: number
}

export interface ThermalResult {
  // degrees Celsius.
  temperature: number[]
  mode: ThermalMode
  temperature_unit: TemperatureUnit
  tga: TgaResult | null
  dsc: DscResult | null
}

export function analyzeThermal(
  temperature: number[],
  signal: number[],
  options: ThermalOptions,
): Promise<ThermalResult> {
  return postJson<ThermalResult>('/api/v1/thermal/analyze', { temperature, signal, ...options })
}

// Temperature-programmed reduction and desorption (TPR and TPD) -----------------------------------

export type TpdrMode = 'tpr' | 'tpd'
export type TpdrBaseline = 'linear' | 'none'
export type TpdrShape = 'gaussian' | 'lorentzian'

export interface TpdrOptions {
  mode: TpdrMode
  temperature_unit: TemperatureUnit
  // K/min.
  heating_rate: number
  // In the temperature unit; null for an end of the curve.
  range_start: number | null
  range_end: number | null
  baseline: TpdrBaseline
  invert: boolean
  // degrees.
  smoothing: number
  // % of the tallest peak.
  min_prominence: number
  shoulders: boolean
  // In the temperature unit; null to find the peaks.
  positions: number[] | null
  shape: TpdrShape
  // µmol per signal × second.
  calibration: number | null
  // mg.
  sample_mass: number | null
  // 1/s.
  prefactor: number
}

export interface TpdrPeak {
  position: number
  fwhm: number
  height: number
  area: number
  area_time: number
  share: number
  amount: number | null
  amount_per_gram: number | null
  // kJ/mol.
  activation_energy: number | null
}

export interface TpdrResult {
  // degrees Celsius.
  temperature: number[]
  signal: number[]
  baseline: number[]
  mode: TpdrMode
  temperature_unit: TemperatureUnit
  range_start: number
  range_end: number
  range_temperature: number[]
  corrected: number[]
  peaks: TpdrPeak[]
  components: number[][]
  fit: number[] | null
  r_squared: number | null
  total_area: number
  total_area_time: number
  total_amount: number | null
  total_per_gram: number | null
  shape: TpdrShape
  heating_rate: number
  calibration: number | null
  sample_mass: number | null
  prefactor: number
}

export function analyzeTpdr(
  temperature: number[],
  signal: number[],
  options: TpdrOptions,
): Promise<TpdrResult> {
  return postJson<TpdrResult>('/api/v1/tpdr/analyze', { temperature, signal, ...options })
}
