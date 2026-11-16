import type { RamanPeak, RamanResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export type RamanView = 'original' | 'corrected'

export interface RamanLabels {
  raw: string
  smoothed: string
  baseline: string
  corrected: string
  fit: string
  peaks: string
  xAxis: string
  yAxis: string
}

export interface RamanOutcome {
  result: RamanResult
  // The intensity as it was read from the file, before spikes were removed.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  raw: '#94a3b8',
  smoothed: '#0d9488',
  baseline: '#f59e0b',
  corrected: '#0d9488',
  fit: '#7c3aed',
  peaks: '#ef4444',
}

// The value of a curve at a position between two of its points.
export function valueAt(xs: number[], ys: number[], position: number): number {
  const index = xs.findIndex((x) => x >= position)
  if (index === -1) return ys[ys.length - 1] ?? 0
  if (index === 0) return ys[0] ?? 0
  const x0 = xs[index - 1] ?? 0
  const x1 = xs[index] ?? 0
  const y0 = ys[index - 1] ?? 0
  const y1 = ys[index] ?? 0
  const span = x1 - x0
  return span === 0 ? y1 : y0 + ((position - x0) / span) * (y1 - y0)
}

function round(value: number): number {
  return Number(value.toFixed(4))
}

export function ramanPeaksToCsv(peaks: RamanPeak[], materials?: (string | null)[]): string {
  const base = 'raman_shift_cm-1,height,relative_percent,fwhm_cm-1,area,fitted'
  const header = materials ? `${base},material` : base
  const rows = peaks.map((peak, index) => {
    const cells: (string | number)[] = [
      round(peak.position),
      round(peak.height),
      round(peak.relative_intensity),
      round(peak.fwhm),
      round(peak.area),
      peak.fitted ? 'yes' : 'no',
    ]
    if (materials) {
      const name = materials[index] ?? ''
      cells.push(/[",\n]/.test(name) ? `"${name.replaceAll('"', '""')}"` : name)
    }
    return cells.join(',')
  })
  return [header, ...rows].join('\n')
}

function line(
  name: string,
  shifts: number[],
  values: number[],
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
    data: shifts.map((shift, index) => [shift, values[index] ?? 0]),
    lineStyle: { color, width, type: dashed ? 'dashed' : 'solid' },
    itemStyle: { color },
  }
}

function peakSeries(result: RamanResult, view: RamanView, name: string): XrdSeries {
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 11,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color: COLORS.peaks },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
    data: result.peaks.map((peak) => ({
      name: peak.position.toFixed(1),
      value: [
        peak.position,
        view === 'original'
          ? peak.height + valueAt(result.shift, result.baseline, peak.position)
          : peak.height,
      ],
    })),
  }
}

export function buildRamanOption(
  result: RamanResult,
  raw: number[],
  view: RamanView,
  labels: RamanLabels,
): XrdOption {
  const shifts = result.shift
  const curves =
    view === 'corrected'
      ? [
          line(labels.corrected, shifts, result.corrected, COLORS.corrected, 1.6),
          ...(result.fit ? [line(labels.fit, shifts, result.fit, COLORS.fit, 1.4, true)] : []),
        ]
      : [
          line(labels.raw, shifts, raw, COLORS.raw, 1),
          line(labels.smoothed, shifts, result.smoothed, COLORS.smoothed, 1.6),
          line(labels.baseline, shifts, result.baseline, COLORS.baseline, 1.4, true),
        ]
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8 },
    grid: { left: 64, right: 28, top: 56, bottom: 96 },
    xAxis: { type: 'value', name: labels.xAxis, nameLocation: 'middle', nameGap: 30, scale: true },
    yAxis: { type: 'value', name: labels.yAxis, nameLocation: 'middle', nameGap: 48 },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series: [...curves, peakSeries(result, view, labels.peaks)],
  }
}
