import type { FtirGroup, FtirPeak, FtirResult, FtirYKind } from '../api'
import { valueAt } from './raman'
import type { XrdOption, XrdSeries } from './xrd'

// "original" shows the data in its own unit, transmittance or absorbance, with the baseline;
// "absorbance" shows the absorbance with the baseline taken off, where the peaks are measured.
export type FtirView = 'original' | 'absorbance'

export interface FtirLabels {
  raw: string
  smoothed: string
  baseline: string
  corrected: string
  peaks: string
  xAxis: string
  transmittance: string
  absorbance: string
}

export interface FtirOutcome {
  result: FtirResult
  // The intensity as it was read from the file, in its own unit.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  raw: '#94a3b8',
  smoothed: '#e11d48',
  baseline: '#f59e0b',
  corrected: '#e11d48',
  peaks: '#7c3aed',
}

export function isTransmittance(kind: FtirYKind): boolean {
  return kind !== 'absorbance'
}

// Absorbance as percent transmittance: T = 10^-A.
function toPercent(absorbance: number[]): number[] {
  return absorbance.map((value) => 100 * 10 ** -value)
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

function peakSeries(result: FtirResult, view: FtirView, kind: FtirYKind, name: string): XrdSeries {
  // In transmittance a band is a dip, so its marker points up from below.
  const dip = view === 'original' && isTransmittance(kind)
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 11,
    symbolRotate: dip ? 0 : 180,
    z: 10,
    itemStyle: { color: COLORS.peaks },
    label: { show: true, position: dip ? 'bottom' : 'top', formatter: '{b}', fontSize: 11 },
    // Close bands, like the two of CO₂, would print their numbers on top of each other.
    labelLayout: { hideOverlap: true },
    data: result.peaks.map((peak) => {
      let y = peak.height
      if (view === 'original') {
        y = dip
          ? (peak.transmittance ?? 0)
          : peak.height + valueAt(result.wavenumber, result.baseline, peak.position)
      }
      return { name: peak.position.toFixed(0), value: [peak.position, y] }
    }),
  }
}

export function buildFtirOption(
  result: FtirResult,
  raw: number[],
  view: FtirView,
  kind: FtirYKind,
  labels: FtirLabels,
): XrdOption {
  const xs = result.wavenumber
  let curves: XrdSeries[]
  let yName = labels.absorbance
  if (view === 'absorbance') {
    curves = [line(labels.corrected, xs, result.corrected, COLORS.corrected, 1.6)]
  } else if (isTransmittance(kind)) {
    yName = labels.transmittance
    curves = [
      line(
        labels.raw,
        xs,
        kind === 'transmittance' ? raw.map((value) => value * 100) : raw,
        COLORS.raw,
        1,
      ),
      line(labels.smoothed, xs, toPercent(result.smoothed), COLORS.smoothed, 1.6),
      line(labels.baseline, xs, toPercent(result.baseline), COLORS.baseline, 1.4, true),
    ]
  } else {
    curves = [
      line(labels.raw, xs, raw, COLORS.raw, 1),
      line(labels.smoothed, xs, result.smoothed, COLORS.smoothed, 1.6),
      line(labels.baseline, xs, result.baseline, COLORS.baseline, 1.4, true),
    ]
  }
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8 },
    grid: { left: 64, right: 28, top: 56, bottom: 96 },
    // Infrared spectra are drawn from high to low wavenumbers, over the measured range only.
    xAxis: {
      type: 'value',
      name: labels.xAxis,
      nameLocation: 'middle',
      nameGap: 30,
      min: 'dataMin',
      max: 'dataMax',
      inverse: true,
    },
    yAxis: { type: 'value', name: yName, nameLocation: 'middle', nameGap: 48, scale: true },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series: [...curves, peakSeries(result, view, kind, labels.peaks)],
  }
}

function round(value: number): number {
  return Number(value.toFixed(4))
}

function cell(text: string): string {
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

// The peaks as CSV, with the groups each could belong to, likeliest first.
export function ftirPeaksToCsv(
  peaks: FtirPeak[],
  groups: FtirGroup[],
  name: (group: FtirGroup) => string,
): string {
  const byId = new Map(groups.map((group) => [group.id, group]))
  const header =
    'wavenumber_cm-1,absorbance,relative_percent,fwhm_cm-1,transmittance_percent,groups'
  const rows = peaks.map((peak) => {
    const named = peak.groups
      .map((id) => byId.get(id))
      .filter((group): group is FtirGroup => group !== undefined)
      .map(name)
      .join(' | ')
    return [
      round(peak.position),
      round(peak.height),
      round(peak.relative_intensity),
      round(peak.fwhm),
      peak.transmittance === null ? '' : round(peak.transmittance),
      cell(named),
    ].join(',')
  })
  return [header, ...rows].join('\n')
}

// A group and the peaks that name it first.
export interface FoundGroup {
  group: FtirGroup
  peaks: number[]
}

// The groups each peak names first, in the order of the peaks' wavenumbers, high to low.
export function foundGroups(result: FtirResult): FoundGroup[] {
  const byId = new Map(result.groups.map((group) => [group.id, group]))
  const found = new Map<string, FoundGroup>()
  const peaks = [...result.peaks].sort((a, b) => b.position - a.position)
  for (const peak of peaks) {
    const first = peak.groups[0]
    const group = first === undefined ? undefined : byId.get(first)
    if (!group) continue
    const entry = found.get(group.id) ?? { group, peaks: [] }
    entry.peaks.push(peak.position)
    found.set(group.id, entry)
  }
  return [...found.values()]
}
