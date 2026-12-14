import type { TpdrResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export type TpdrView = 'fit' | 'raw'
export const TPDR_VIEWS: TpdrView[] = ['fit', 'raw']

export interface TpdrLabels {
  corrected: string
  fit: string
  component: (index: number) => string
  peaks: string
  signal: string
  baseline: string
  range: string
  temperature: string
  signalAxis: string
}

export interface TpdrOutcome {
  result: TpdrResult
  // The signal as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  corrected: '#94a3b8',
  fit: '#6b21a8',
  signal: '#334155',
  baseline: '#64748b',
  marker: '#7e22ce',
  range: 'rgba(168, 85, 247, 0.08)',
}
// One colour a component, in turn.
const COMPONENT_COLORS = [
  '#2563eb',
  '#dc2626',
  '#059669',
  '#d97706',
  '#db2777',
  '#0891b2',
  '#65a30d',
  '#7c3aed',
]

function pairs(xs: number[], ys: number[]): [number, number][] {
  return xs.map((x, index) => [x, ys[index] ?? 0])
}

function line(
  name: string,
  points: [number, number][],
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
    data: points,
    lineStyle: { color, width, type: dashed ? 'dashed' : 'solid' },
    itemStyle: { color },
  }
}

export function componentColor(index: number): string {
  return COMPONENT_COLORS[index % COMPONENT_COLORS.length] ?? COLORS.fit
}

function fitSeries(result: TpdrResult, labels: TpdrLabels): XrdSeries[] {
  const t = result.range_temperature
  const series = [line(labels.corrected, pairs(t, result.corrected), COLORS.corrected, 1)]
  result.components.forEach((curve, index) => {
    const color = componentColor(index)
    series.push({
      ...line(labels.component(index + 1), pairs(t, curve), color, 1.2),
      areaStyle: { color, opacity: 0.12 },
    })
  })
  if (result.fit) series.push(line(labels.fit, pairs(t, result.fit), COLORS.fit, 1.8))
  if (result.peaks.length > 0) {
    series.push({
      type: 'scatter',
      name: labels.peaks,
      symbol: 'triangle',
      symbolSize: 10,
      symbolRotate: 180,
      z: 10,
      itemStyle: { color: COLORS.marker },
      label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
      labelLayout: { hideOverlap: true },
      data: result.peaks.map((peak) => ({
        name: `${peak.position.toFixed(0)} °C`,
        value: [peak.position, peak.height],
      })),
    })
  }
  return series
}

function rawSeries(result: TpdrResult, labels: TpdrLabels): XrdSeries[] {
  const signal = line(labels.signal, pairs(result.temperature, result.signal), COLORS.signal, 1.4)
  signal.markArea = {
    silent: true,
    itemStyle: { color: COLORS.range },
    label: { position: 'insideTop', fontSize: 11, color: '#6b21a8' },
    data: [[{ name: labels.range, xAxis: result.range_start }, { xAxis: result.range_end }]],
  }
  const baseline = line(
    labels.baseline,
    pairs(result.temperature, result.baseline),
    COLORS.baseline,
    1,
    true,
  )
  return [signal, baseline]
}

// The fit: the signal less its baseline in the range, its components and their sum, with the
// tops marked. The raw view: the signal as read, its baseline and the range analysed.
export function buildTpdrOption(
  outcome: TpdrOutcome,
  view: TpdrView,
  labels: TpdrLabels,
): XrdOption {
  const { result } = outcome
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 72, right: 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: labels.temperature,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Math.floor(min),
      max: ({ max }: { max: number }) => Math.ceil(max),
    },
    yAxis: {
      type: 'value',
      name: labels.signalAxis,
      nameLocation: 'middle',
      nameGap: 56,
      scale: true,
      boundaryGap: ['5%', '15%'],
    },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series: view === 'fit' ? fitSeries(result, labels) : rawSeries(result, labels),
  }
}

function round(value: number): number {
  return Number(value.toPrecision(8))
}

function csv(header: string, rows: (number | string | null)[][]): string {
  const lines = rows.map((row) =>
    row.map((cell) => (typeof cell === 'number' ? round(cell) : (cell ?? ''))).join(','),
  )
  return [header, ...lines].join('\n')
}

// The view as CSV: the range with the corrected signal, the fit and each component, or the whole
// curve with its baseline.
export function tpdrCurveCsv(result: TpdrResult, view: TpdrView): string {
  if (view === 'raw') {
    return csv(
      'temperature_C,signal,baseline',
      result.temperature.map((t, index) => [
        t,
        result.signal[index] ?? 0,
        result.baseline[index] ?? 0,
      ]),
    )
  }
  const names = result.components.map((_, index) => `component_${index + 1}`)
  const header = ['temperature_C', 'corrected', ...(result.fit ? ['fit'] : []), ...names]
  return csv(
    header.join(','),
    result.range_temperature.map((t, index) => [
      t,
      result.corrected[index] ?? 0,
      ...(result.fit ? [result.fit[index] ?? 0] : []),
      ...result.components.map((curve) => curve[index] ?? 0),
    ]),
  )
}

// The components as CSV.
export function tpdrPeaksCsv(result: TpdrResult): string {
  return csv(
    'component,top_C,fwhm_C,height,area_signal_C,area_signal_s,share_percent,amount_umol,amount_umol_per_g,activation_energy_kJ_mol',
    result.peaks.map((peak, index) => [
      index + 1,
      peak.position,
      peak.fwhm,
      peak.height,
      peak.area,
      peak.area_time,
      peak.share,
      peak.amount,
      peak.amount_per_gram,
      peak.activation_energy,
    ]),
  )
}
