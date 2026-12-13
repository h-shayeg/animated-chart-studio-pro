import type { XasResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export type XasView = 'mu' | 'normalized' | 'k' | 'r'

export interface XasLabels {
  mu: string
  preEdge: string
  postEdge: string
  background: string
  flattened: string
  normalized: string
  e0: string
  whiteLine: string
  chi: (weight: number) => string
  window: string
  magnitude: string
  real: string
  peaks: string
  energy: string
  absorption: string
  normalizedAxis: string
  k: string
  chiAxis: (weight: number) => string
  r: string
  chirAxis: (weight: number) => string
}

export interface XasOutcome {
  result: XasResult
  // mu as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  data: '#334155',
  pre: '#0ea5e9',
  post: '#f97316',
  background: '#16a34a',
  normalized: '#94a3b8',
  marker: '#c2410c',
  window: '#a3a3a3',
  real: '#7c3aed',
}

function line(
  name: string,
  xs: number[],
  ys: number[],
  color: string,
  width: number,
  dashed = false,
): XrdSeries {
  return {
    type: 'line',
    name,
    showSymbol: false,
    sampling: 'lttb',
    animationDuration: ANIMATION_MS,
    data: xs.map((x, index) => [x, ys[index] ?? 0]),
    lineStyle: { color, width, type: dashed ? 'dashed' : 'solid' },
    itemStyle: { color },
  }
}

function markers(name: string, points: { x: number; y: number; label: string }[]): XrdSeries {
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 10,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color: COLORS.marker },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
    data: points.map((point) => ({ name: point.label, value: [point.x, point.y] })),
  }
}

// The value of `ys` at `x`, between the two nearest points.
function at(xs: number[], ys: number[], x: number): number {
  const index = xs.findIndex((value) => value >= x)
  if (index <= 0) return ys[Math.max(index, 0)] ?? 0
  const x0 = xs[index - 1] ?? 0
  const x1 = xs[index] ?? 0
  const y0 = ys[index - 1] ?? 0
  const y1 = ys[index] ?? 0
  return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

function seriesOf(result: XasResult, view: XasView, labels: XasLabels): XrdSeries[] {
  const { energy } = result
  if (view === 'mu') {
    return [
      line(labels.mu, energy, result.mu, COLORS.data, 1.4),
      line(labels.preEdge, energy, result.pre_edge, COLORS.pre, 1.2, true),
      line(labels.postEdge, energy, result.post_edge, COLORS.post, 1.2, true),
      ...(result.background.length > 0
        ? [
            line(
              labels.background,
              result.background.map(([x = 0]) => x),
              result.background.map(([, y = 0]) => y),
              COLORS.background,
              1.3,
            ),
          ]
        : []),
      markers(labels.e0, [
        { x: result.e0, y: at(energy, result.mu, result.e0), label: `E0 ${result.e0.toFixed(1)}` },
      ]),
    ]
  }
  if (view === 'normalized') {
    const points = [
      {
        x: result.e0,
        y: at(energy, result.flattened, result.e0),
        label: `E0 ${result.e0.toFixed(1)}`,
      },
    ]
    if (result.white_line_energy !== null && result.white_line_height !== null) {
      points.push({
        x: result.white_line_energy,
        y: result.white_line_height,
        label: result.white_line_energy.toFixed(1),
      })
    }
    return [
      line(labels.flattened, energy, result.flattened, COLORS.data, 1.5),
      line(labels.normalized, energy, result.normalized, COLORS.normalized, 1, true),
      markers(labels.whiteLine, points),
    ]
  }
  if (view === 'k') {
    const weighted = result.chi_weighted
    const top = Math.max(...weighted.map(Math.abs), 1e-12)
    return [
      line(labels.chi(result.kweight), result.k, weighted, COLORS.data, 1.4),
      line(
        labels.window,
        result.k,
        result.window.map((value) => value * top),
        COLORS.window,
        1,
        true,
      ),
    ]
  }
  return [
    line(labels.magnitude, result.r, result.chir_magnitude, COLORS.data, 1.6),
    line(labels.real, result.r, result.chir_real, COLORS.real, 1, true),
    markers(
      labels.peaks,
      result.peaks.map((peak) => ({ x: peak.r, y: peak.magnitude, label: peak.r.toFixed(2) })),
    ),
  ]
}

function axisNames(result: XasResult, view: XasView, labels: XasLabels): [string, string] {
  if (view === 'mu') return [labels.energy, labels.absorption]
  if (view === 'normalized') return [labels.energy, labels.normalizedAxis]
  if (view === 'k') return [labels.k, labels.chiAxis(result.kweight)]
  return [labels.r, labels.chirAxis(result.kweight)]
}

// One view of the spectrum: mu with its lines, the normalised spectrum, chi(k) or |chi(R)|.
export function buildXasOption(outcome: XasOutcome, view: XasView, labels: XasLabels): XrdOption {
  const { result } = outcome
  const [xName, yName] = axisNames(result, view, labels)
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 72, right: 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: xName,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Number((Math.floor(min * 10) / 10).toFixed(1)),
      max: ({ max }: { max: number }) => Number((Math.ceil(max * 10) / 10).toFixed(1)),
    },
    yAxis: { type: 'value', name: yName, nameLocation: 'middle', nameGap: 56, scale: true },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series: seriesOf(result, view, labels),
  }
}

function round(value: number): number {
  return Number(value.toFixed(6))
}

// The numbers of a view as CSV.
export function xasViewToCsv(result: XasResult, view: XasView): string {
  if (view === 'k') {
    const header = `k_inverse_angstrom,chi,chi_k${result.kweight},window`
    const rows = result.k.map((k, index) =>
      [k, result.chi[index] ?? 0, result.chi_weighted[index] ?? 0, result.window[index] ?? 0]
        .map(round)
        .join(','),
    )
    return [header, ...rows].join('\n')
  }
  if (view === 'r') {
    const header = 'r_angstrom,magnitude,real,imaginary'
    const rows = result.r.map((r, index) =>
      [
        r,
        result.chir_magnitude[index] ?? 0,
        result.chir_real[index] ?? 0,
        result.chir_imaginary[index] ?? 0,
      ]
        .map(round)
        .join(','),
    )
    return [header, ...rows].join('\n')
  }
  const header = 'energy_eV,mu,pre_edge,post_edge,normalized,flattened'
  const rows = result.energy.map((energy, index) =>
    [
      energy,
      result.mu[index] ?? 0,
      result.pre_edge[index] ?? 0,
      result.post_edge[index] ?? 0,
      result.normalized[index] ?? 0,
      result.flattened[index] ?? 0,
    ]
      .map(round)
      .join(','),
  )
  return [header, ...rows].join('\n')
}
