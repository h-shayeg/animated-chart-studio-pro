import type { MsAdduct, MsResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export interface MsLabels {
  spectrum: string
  // As in "[M+H]⁺, expected": the pattern of the chosen adduct, drawn downwards.
  expected: (adduct: string) => string
  xAxis: string
  yAxis: string
}

export interface MsOutcome {
  result: MsResult
  // The intensities as they were read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = { spectrum: '#334155', labels: '#1d4ed8', expected: '#dc2626' }
// The most intense peaks are named on the chart.
const LABELLED = 12
const SUPERSCRIPTS: Record<string, string> = {
  '+': '⁺',
  '-': '⁻',
  '.': '•',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
}

// "[M+2H]2+" as chemists write it: "[M+2H]²⁺"; "[M-H]-" as "[M−H]⁻"; "[M]+." as "[M]⁺•".
export function adductLabel(name: string): string {
  const end = name.lastIndexOf(']')
  const inside = name
    .slice(0, end + 1)
    .replaceAll('-', '−')
    .replace('NH4', 'NH₄')
  const charge = [...name.slice(end + 1)].map((sign) => SUPERSCRIPTS[sign] ?? sign).join('')
  return inside + charge
}

// m/z with as many decimals as the data has: four for accurate masses, one for unit masses.
export function mzDecimals(result: MsResult): number {
  return result.mode === 'profile' || result.peaks.some((peak) => !Number.isInteger(peak.mz))
    ? 4
    : 1
}

function sticks(points: [number, number][]): number[][] {
  return points.flatMap(([x, y]) => [
    [x, 0],
    [x, y],
    [x, 0],
  ])
}

export function buildMsOption(
  outcome: MsOutcome,
  labels: MsLabels,
  adduct: MsAdduct | null,
): XrdOption {
  const { result } = outcome
  const decimals = mzDecimals(result)
  const points = result.mz.map((x, index): [number, number] => [x, result.intensity[index] ?? 0])
  const spectrum: XrdSeries = {
    type: 'line',
    name: labels.spectrum,
    showSymbol: false,
    animationDuration: ANIMATION_MS,
    // Profile data is a curve; centroids are drawn as sticks.
    ...(result.mode === 'profile' ? { sampling: 'lttb', data: points } : { data: sticks(points) }),
    lineStyle: { color: COLORS.spectrum, width: 1 },
    itemStyle: { color: COLORS.spectrum },
  }
  const named = [...result.peaks].sort((a, b) => b.intensity - a.intensity).slice(0, LABELLED)
  const tops: XrdSeries = {
    type: 'scatter',
    name: labels.spectrum,
    symbolSize: 4,
    animationDuration: ANIMATION_MS,
    data: named.map((peak) => [peak.mz, peak.intensity]),
    itemStyle: { color: COLORS.labels },
    label: {
      show: true,
      position: 'top',
      fontSize: 10,
      color: COLORS.labels,
      formatter: (item: { value: number[] }) => (item.value[0] ?? 0).toFixed(decimals),
    },
    // Labels of close peaks would sit on each other: the smaller give way.
    labelLayout: { hideOverlap: true },
    tooltip: { show: false },
  }
  const series: XrdSeries[] = [spectrum, tops]
  const legend = [labels.spectrum]
  if (adduct?.found && adduct.intensity !== null) {
    const name = labels.expected(adductLabel(adduct.name))
    const scale = adduct.intensity
    // The expected pattern hangs below the axis, scaled to the observed peak it matched.
    series.push({
      type: 'line',
      name,
      showSymbol: false,
      animationDuration: ANIMATION_MS,
      data: sticks(adduct.pattern.map((row): [number, number] => [row.mz, -row.relative * scale])),
      lineStyle: { color: COLORS.expected, width: 1.5 },
      itemStyle: { color: COLORS.expected },
    })
    legend.push(name)
  }
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, data: legend },
    grid: { left: 72, right: 36, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: labels.xAxis,
      nameLocation: 'middle',
      nameGap: 30,
      // Whole m/z at the ends, not the first and last points' values.
      min: (range: { min: number }) => Math.floor(range.min),
      max: (range: { max: number }) => Math.ceil(range.max),
    },
    yAxis: { type: 'value', name: labels.yAxis, nameLocation: 'middle', nameGap: 56 },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(6))
}

function optional(value: number | null): string {
  return value === null ? '' : String(round(value))
}

// The peaks as CSV, by rising m/z.
export function msPeaksToCsv(result: MsResult): string {
  const header = 'mz,intensity,relative_percent,width,resolution,charge,cluster'
  const rows = result.peaks.map((peak) =>
    [
      round(peak.mz),
      round(peak.intensity),
      round(peak.relative),
      optional(peak.width),
      peak.resolution === null ? '' : Math.round(peak.resolution),
      peak.charge ?? '',
      peak.cluster ?? '',
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

// An adduct's expected isotope pattern beside what was observed.
export function msPatternToCsv(adduct: MsAdduct): string {
  const header = 'mz_expected,relative_expected,mz_observed,relative_observed,error_ppm'
  const rows = adduct.pattern.map((row) =>
    [
      round(row.mz),
      round(row.relative),
      optional(row.observed_mz),
      optional(row.observed_relative),
      row.error_ppm === null ? '' : row.error_ppm.toFixed(2),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}
