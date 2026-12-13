import type { NmrResult, NmrSignal, NmrSignalKind } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export interface NmrLabels {
  spectrum: string
  integrals: string
  xAxis: string
  yAxis: string
  // The short mark of a signal that is not the sample's: "solvent", "H₂O", "TMS".
  kind: (kind: Exclude<NmrSignalKind, 'sample'>) => string
}

export interface NmrOutcome {
  result: NmrResult
  // The spectrum as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  spectrum: '#334155',
  integral: '#a21caf',
  other: '#94a3b8',
}
// Integral curves are drawn on the spectrum's own scale: each starts this share of the tallest
// point above zero, and the largest rises a further INTEGRAL_HEIGHT of it.
const INTEGRAL_BASE = 0.04
const INTEGRAL_HEIGHT = 0.75

// Where `value` would go in the rising list `xs`.
function indexOf(xs: number[], value: number): number {
  let low = 0
  let high = xs.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((xs[middle] ?? 0) < value) low = middle + 1
    else high = middle
  }
  return low
}

// The running integral of a signal, from its high-shift end down, as it is drawn under a
// spectrum whose axis runs from high to low shifts.
export function integralCurve(result: NmrResult, signal: NmrSignal): number[][] {
  const xs = result.shift
  const ys = result.intensity
  const first = indexOf(xs, signal.start)
  const last = Math.min(indexOf(xs, signal.end), xs.length - 1)
  const points: number[][] = []
  let total = 0
  for (let index = last; index >= first; index -= 1) {
    if (index < last) {
      const width = (xs[index + 1] ?? 0) - (xs[index] ?? 0)
      total += (((ys[index + 1] ?? 0) + (ys[index] ?? 0)) / 2) * width
    }
    points.push([xs[index] ?? 0, total])
  }
  return points
}

function countText(signal: NmrSignal): string {
  return signal.count === null ? signal.integral.toPrecision(3) : signal.count.toFixed(2)
}

export function buildNmrOption(outcome: NmrOutcome, labels: NmrLabels): XrdOption {
  const { result } = outcome
  const spectrum: XrdSeries = {
    type: 'line',
    name: labels.spectrum,
    showSymbol: false,
    sampling: 'lttb',
    animationDuration: ANIMATION_MS,
    data: result.shift.map((x, index) => [x, result.intensity[index] ?? 0]),
    lineStyle: { color: COLORS.spectrum, width: 1 },
    itemStyle: { color: COLORS.spectrum },
    // The solvent, water, standard and 13C satellites are shaded and named, not integrated.
    markArea: {
      silent: true,
      itemStyle: { color: 'rgba(148, 163, 184, 0.18)' },
      label: { position: 'insideTop', fontSize: 10, color: '#64748b' },
      data: result.signals
        .filter((signal) => signal.kind !== 'sample')
        .map((signal) => [
          {
            xAxis: signal.start,
            name: labels.kind(signal.kind as Exclude<NmrSignalKind, 'sample'>),
          },
          { xAxis: signal.end },
        ]),
    },
  }
  const sample = result.signals.filter((signal) => signal.kind === 'sample')
  const largest = Math.max(...sample.map((signal) => signal.integral), 0)
  let top = 0
  for (const value of result.intensity) if (value > top) top = value
  const scale = largest > 0 ? (INTEGRAL_HEIGHT * top) / largest : 0
  const integrals: XrdSeries[] = sample.map((signal) => ({
    type: 'line',
    // One name for all of them: one entry in the legend.
    name: labels.integrals,
    showSymbol: false,
    animationDuration: ANIMATION_MS,
    data: integralCurve(result, signal).map(([x, value]) => [
      x,
      INTEGRAL_BASE * top + scale * (value ?? 0),
    ]),
    lineStyle: { color: COLORS.integral, width: 1.4 },
    itemStyle: { color: COLORS.integral },
    endLabel: { show: true, formatter: countText(signal), fontSize: 11, color: COLORS.integral },
    tooltip: { show: false },
  }))
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, data: [labels.spectrum, labels.integrals] },
    grid: { left: 64, right: 36, top: 56, bottom: 96 },
    // NMR spectra are drawn from high to low shifts.
    xAxis: {
      type: 'value',
      name: labels.xAxis,
      nameLocation: 'middle',
      nameGap: 30,
      min: 'dataMin',
      max: 'dataMax',
      inverse: true,
    },
    yAxis: { type: 'value', name: labels.yAxis, nameLocation: 'middle', nameGap: 48, scale: true },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series: [spectrum, ...integrals],
  }
}

function round(value: number): number {
  return Number(value.toFixed(6))
}

function cell(text: string): string {
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

// The signals as CSV, highest shift first.
export function nmrSignalsToCsv(result: NmrResult): string {
  const header =
    'shift_ppm,start_ppm,end_ppm,multiplicity,couplings_hz,lines,integral,nuclei,rounded,concentration_mM,kind'
  const rows = result.signals.map((signal) =>
    [
      round(signal.shift),
      round(signal.start),
      round(signal.end),
      signal.multiplicity,
      cell(signal.couplings.map((coupling) => coupling.toFixed(2)).join(' ')),
      signal.lines,
      round(signal.integral),
      signal.count === null ? '' : round(signal.count),
      signal.rounded ?? '',
      signal.concentration === null ? '' : round(signal.concentration),
      signal.kind,
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

// The referenced spectrum, less its baseline, with the baseline.
export function nmrSpectrumToCsv(result: NmrResult): string {
  const header = 'shift_ppm,intensity,baseline'
  const rows = result.shift.map((shift, index) =>
    [shift, result.intensity[index] ?? 0, result.baseline[index] ?? 0].map(round).join(','),
  )
  return [header, ...rows].join('\n')
}
