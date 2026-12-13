import type { XpsComponent, XpsElement, XpsResult, XpsState } from '../api'
import { valueAt } from './raman'
import type { XrdOption, XrdSeries } from './xrd'

export interface XpsLabels {
  measured: string
  baseline: string
  background: string
  fit: string
  // The name of component n, with {{n}} in it.
  component: (number: number) => string
  peaks: string
  unassigned: string
  windows: string
  bindingEnergy: string
  intensity: string
}

export interface XpsOutcome {
  result: XpsResult
  // The intensity as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  measured: '#64748b',
  baseline: '#f59e0b',
  windows: '#0ea5e9',
  fit: '#dc2626',
  components: ['#0284c7', '#a855f7', '#f97316', '#14b8a6', '#e11d48', '#84cc16', '#6366f1'],
  marker: '#0369a1',
  unassigned: '#94a3b8',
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

function surveySeries(result: XpsResult, labels: XpsLabels): XrdSeries[] {
  const { energy, intensity } = result
  // Every element's background carries one name, so the legend shows and hides them together.
  const windows = result.elements.map((element) =>
    line(
      labels.windows,
      element.background.map(([x = 0]) => x),
      element.background.map(([, y = 0]) => y),
      COLORS.windows,
      1.6,
    ),
  )
  const at = (position: number) => valueAt(energy, intensity, position)
  const named = result.peaks.filter((peak) => peak.label !== null)
  const unnamed = result.peaks.filter((peak) => peak.label === null)
  return [
    line(labels.measured, energy, intensity, COLORS.measured, 1.2),
    line(labels.baseline, energy, result.background, COLORS.baseline, 1.2, true),
    ...windows,
    markers(
      labels.peaks,
      named.map((peak) => ({ x: peak.position, y: at(peak.position), label: peak.label ?? '' })),
      COLORS.marker,
      true,
    ),
    ...(unnamed.length > 0
      ? [
          markers(
            labels.unassigned,
            unnamed.map((peak) => ({
              x: peak.position,
              y: at(peak.position),
              label: peak.position.toFixed(1),
            })),
            COLORS.unassigned,
            false,
          ),
        ]
      : []),
  ]
}

function regionSeries(result: XpsResult, labels: XpsLabels): XrdSeries[] {
  const { energy } = result
  const fitted = result.components.length > 0
  return [
    line(labels.measured, energy, result.intensity, COLORS.measured, 1.2),
    line(labels.background, energy, result.background, COLORS.baseline, 1.2, true),
    ...result.components.map((curve, index) =>
      line(
        labels.component(index + 1),
        energy,
        curve,
        COLORS.components[index % COLORS.components.length] ?? COLORS.fit,
        1.3,
        true,
      ),
    ),
    ...(fitted ? [line(labels.fit, energy, result.fit, COLORS.fit, 1.8)] : []),
    ...(fitted
      ? [
          markers(
            labels.peaks,
            result.bands.map((band) => ({
              x: band.center,
              y: valueAt(energy, result.fit, band.center),
              label: band.center.toFixed(1),
            })),
            COLORS.marker,
            true,
          ),
        ]
      : []),
  ]
}

// Binding energy runs from high to low, as XPS spectra are drawn.
export function buildXpsOption(outcome: XpsOutcome, labels: XpsLabels): XrdOption {
  const { result } = outcome
  const series =
    result.mode === 'survey' ? surveySeries(result, labels) : regionSeries(result, labels)
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 72, right: 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      inverse: true,
      name: labels.bindingEnergy,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Number((Math.floor(min * 10) / 10).toFixed(1)),
      max: ({ max }: { max: number }) => Number((Math.ceil(max * 10) / 10).toFixed(1)),
    },
    yAxis: {
      type: 'value',
      name: labels.intensity,
      nameLocation: 'middle',
      nameGap: 56,
      scale: true,
    },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(4))
}

// A CSV field, quoted when it holds a comma or a quote.
function field(value: string | number): string {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// "TiO2 (Ti 2p3/2, 458.6 eV)".
export function stateText(state: XpsState): string {
  return `${state.label} (${state.element} ${state.line}, ${state.be.toFixed(1)} eV)`
}

// Where an element's quantified line was seen, or its usual position when it was not.
export function elementPosition(element: XpsElement): number {
  const match = element.lines.find((line) => line.line === element.line)
  return match?.observed ?? match?.be ?? element.window[0] ?? 0
}

export function xpsElementsToCsv(elements: XpsElement[]): string {
  const header =
    'element,line,position_eV,window_low_eV,window_high_eV,area,rsf,sensitivity,atomic_percent,found,overlaps'
  const rows = elements.map((element) =>
    [
      element.symbol,
      element.main,
      round(elementPosition(element)),
      round(element.window[0] ?? 0),
      round(element.window[1] ?? 0),
      round(element.area),
      round(element.rsf),
      round(element.sensitivity),
      round(element.atomic_percent),
      element.found ? 'yes' : 'no',
      field(element.overlaps.join(' ')),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

export function xpsComponentsToCsv(bands: XpsComponent[]): string {
  const header = 'position_eV,fwhm_eV,height,area,area_percent,possible_states'
  const rows = bands.map((band) =>
    [
      round(band.center),
      round(band.fwhm),
      round(band.height),
      round(band.area),
      round(band.area_percent),
      field(band.states.map(stateText).join('; ')),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}
