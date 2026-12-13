import type { EdsElement, EdsResult } from '../api'
import { valueAt } from './raman'
import type { XrdOption, XrdSeries } from './xrd'

export interface EdsLabels {
  measured: string
  background: string
  fit: string
  peaks: string
  artifacts: string
  unassigned: string
  energy: string
  counts: string
}

export interface EdsOutcome {
  result: EdsResult
  // The counts as they were read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  measured: '#64748b',
  background: '#f59e0b',
  fit: '#dc2626',
  elements: [
    '#0891b2',
    '#7c3aed',
    '#16a34a',
    '#ea580c',
    '#db2777',
    '#2563eb',
    '#65a30d',
    '#9333ea',
  ],
  marker: '#0e7490',
  artifact: '#a8a29e',
  unassigned: '#94a3b8',
}

export function elementColor(index: number): string {
  return COLORS.elements[index % COLORS.elements.length] ?? COLORS.fit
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

function markers(
  name: string,
  points: { x: number; y: number; label: string }[],
  color: string,
  showLabels: boolean,
): XrdSeries {
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 10,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color },
    label: { show: showLabels, position: 'top', formatter: '{b}', fontSize: 11 },
    labelLayout: { hideOverlap: true },
    data: points.map((point) => ({ name: point.label, value: [point.x, point.y] })),
  }
}

// The spectrum with its background, each element's lines, the fit and the peaks named.
export function buildEdsOption(outcome: EdsOutcome, labels: EdsLabels): XrdOption {
  const { result } = outcome
  const { energy, counts } = result
  const at = (position: number) => valueAt(energy, counts, position)
  const named = result.peaks.filter((peak) => peak.label !== null && !peak.artifact)
  const artifacts = result.peaks.filter((peak) => peak.artifact)
  const unnamed = result.peaks.filter((peak) => peak.label === null && !peak.artifact)
  const point = (peak: { energy: number; label: string | null }) => ({
    x: peak.energy,
    y: at(peak.energy),
    label: peak.label ?? peak.energy.toFixed(2),
  })
  const fitted = result.elements.length > 0
  const series: XrdSeries[] = [
    line(labels.measured, energy, counts, COLORS.measured, 1.2),
    line(labels.background, energy, result.background, COLORS.background, 1.2, true),
    ...result.elements.map((element, index) =>
      line(element.symbol, energy, element.curve, elementColor(index), 1.3, true),
    ),
    ...(fitted ? [line(labels.fit, energy, result.fit, COLORS.fit, 1.6)] : []),
    markers(labels.peaks, named.map(point), COLORS.marker, true),
    ...(artifacts.length > 0
      ? [markers(labels.artifacts, artifacts.map(point), COLORS.artifact, true)]
      : []),
    ...(unnamed.length > 0
      ? [markers(labels.unassigned, unnamed.map(point), COLORS.unassigned, false)]
      : []),
  ]
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 72, right: 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: labels.energy,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Number((Math.floor(min * 10) / 10).toFixed(1)),
      max: ({ max }: { max: number }) => Number((Math.ceil(max * 10) / 10).toFixed(1)),
    },
    yAxis: { type: 'value', name: labels.counts, nameLocation: 'middle', nameGap: 56 },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(4))
}

export function edsElementsToCsv(elements: EdsElement[]): string {
  const header =
    'element,family,line,energy_keV,counts,counts_sd,overvoltage,absorption,weight_percent,atomic_percent,atomic_percent_sd,detected,found'
  const rows = elements.map((element) =>
    [
      element.symbol,
      element.family,
      element.line,
      round(element.energy),
      round(element.counts),
      round(element.error),
      round(element.overvoltage),
      round(element.absorption),
      round(element.weight_percent),
      round(element.atomic_percent),
      round(element.atomic_error),
      element.detected ? 'yes' : 'no',
      element.found ? 'yes' : 'no',
    ].join(','),
  )
  return [header, ...rows].join('\n')
}
