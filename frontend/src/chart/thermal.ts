import type { DscEndo, DscResult, TgaResult, ThermalResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

export interface ThermalLabels {
  mass: string
  dtg: string
  heatFlow: string
  baselines: string
  peaks: string
  glassTransition: string
  temperature: string
  massAxis: string
  dtgAxis: string
  heatFlowAxis: (endo: DscEndo) => string
}

export interface ThermalOutcome {
  result: ThermalResult
  // The mass or heat flow as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  mass: '#334155',
  dtg: '#b45309',
  heatFlow: '#334155',
  baseline: '#64748b',
  tangent: '#a3a3a3',
  marker: '#b45309',
  loss: 'rgba(245, 158, 11, 0.14)',
  gain: 'rgba(16, 185, 129, 0.14)',
  endo: 'rgba(239, 68, 68, 0.14)',
  exo: 'rgba(59, 130, 246, 0.14)',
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

interface Marker {
  x: number
  y: number
  label: string
  // A peak that points down is marked from below, its label under it.
  below?: boolean
}

function markers(name: string, points: Marker[]): XrdSeries {
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 10,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color: COLORS.marker },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
    labelLayout: { hideOverlap: true },
    data: points.map((point) =>
      point.below
        ? {
            name: point.label,
            value: [point.x, point.y],
            symbolRotate: 0,
            label: { position: 'bottom' },
          }
        : { name: point.label, value: [point.x, point.y] },
    ),
  }
}

// The value of `ys` at `x`, between the two nearest points.
export function valueAt(xs: number[], ys: number[], x: number): number {
  const index = xs.findIndex((value) => value >= x)
  if (index === -1) return ys[ys.length - 1] ?? 0
  if (index === 0) return ys[0] ?? 0
  const x0 = xs[index - 1] ?? 0
  const x1 = xs[index] ?? 0
  const y0 = ys[index - 1] ?? 0
  const y1 = ys[index] ?? 0
  return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
}

function pairs(xs: number[], ys: number[]): [number, number][] {
  return xs.map((x, index) => [x, ys[index] ?? 0])
}

// A loss as "−12.3 %", a gain as "+0.4 %".
export function formatLoss(loss: number): string {
  const text = Math.abs(loss).toFixed(1)
  return `${loss >= 0 ? '−' : '+'}${text} %`
}

// An enthalpy as "ΔH 40.1 J/g", exothermic ones with their minus sign.
export function formatEnthalpy(enthalpy: number): string {
  const text = Math.abs(enthalpy).toFixed(1)
  return `ΔH ${enthalpy < 0 ? '−' : ''}${text} J/g`
}

function tgaSeries(temperature: number[], tga: TgaResult, labels: ThermalLabels): XrdSeries[] {
  const mass = line(labels.mass, pairs(temperature, tga.mass), COLORS.mass, 1.6)
  if (tga.steps.length > 0) {
    mass.markArea = {
      silent: true,
      label: { position: 'insideTop', fontSize: 11, color: '#92400e' },
      data: tga.steps.map((step) => [
        {
          name: formatLoss(step.loss),
          xAxis: step.start,
          itemStyle: { color: step.loss >= 0 ? COLORS.loss : COLORS.gain },
        },
        { xAxis: step.end },
      ]),
    }
  }
  const dtg = { ...line(labels.dtg, pairs(temperature, tga.dtg), COLORS.dtg, 1.2), yAxisIndex: 1 }
  const peaks = {
    ...markers(
      labels.peaks,
      tga.steps.map((step) => ({
        x: step.peak,
        y: valueAt(temperature, tga.dtg, step.peak),
        label: `${step.peak.toFixed(0)} °C`,
      })),
    ),
    yAxisIndex: 1,
  }
  return [mass, dtg, peaks]
}

// The two baselines of a glass transition, drawn as far again as the step is wide on each side.
function tangents(dsc: DscResult, labels: ThermalLabels): XrdSeries[] {
  const glass = dsc.glass_transition
  if (glass === null) return []
  const reach = Math.max(glass.endset - glass.onset, 1) * 2
  const before = (t: number): [number, number] => [
    t,
    glass.before_slope * t + glass.before_intercept,
  ]
  const after = (t: number): [number, number] => [t, glass.after_slope * t + glass.after_intercept]
  return [
    line(
      labels.glassTransition,
      [before(glass.onset - reach), before(glass.endset)],
      COLORS.tangent,
      1,
      true,
    ),
    line(
      labels.glassTransition,
      [after(glass.onset), after(glass.endset + reach)],
      COLORS.tangent,
      1,
      true,
    ),
  ]
}

function dscSeries(temperature: number[], dsc: DscResult, labels: ThermalLabels): XrdSeries[] {
  const flow = line(labels.heatFlow, pairs(temperature, dsc.heat_flow), COLORS.heatFlow, 1.6)
  if (dsc.peaks.length > 0) {
    flow.markArea = {
      silent: true,
      label: { position: 'insideTop', fontSize: 11, color: '#334155' },
      data: dsc.peaks.map((peak) => [
        {
          name: formatEnthalpy(peak.enthalpy),
          xAxis: peak.start,
          itemStyle: { color: peak.kind === 'endo' ? COLORS.endo : COLORS.exo },
        },
        { xAxis: peak.end },
      ]),
    }
  }
  // Each peak's baseline is its own short line; they share one name, so one legend entry.
  const baselines = dsc.peaks.map((peak) =>
    line(
      labels.baselines,
      [
        [peak.start, peak.baseline_start],
        [peak.end, peak.baseline_end],
      ],
      COLORS.baseline,
      1,
      true,
    ),
  )
  const points: Marker[] = dsc.peaks.map((peak) => ({
    x: peak.peak,
    y: valueAt(temperature, dsc.heat_flow, peak.peak),
    label: `${peak.peak.toFixed(1)} °C`,
    below: (peak.kind === 'endo') === (dsc.endo === 'down'),
  }))
  const glass = dsc.glass_transition
  if (glass !== null) {
    points.push({
      x: glass.midpoint,
      y: valueAt(temperature, dsc.heat_flow, glass.midpoint),
      label: `Tg ${glass.midpoint.toFixed(1)} °C`,
    })
  }
  return [flow, ...baselines, ...tangents(dsc, labels), markers(labels.peaks, points)]
}

// The room left below and above the curve, as a share of its height: for the labels of the
// shaded ranges at the top and the markers of the peaks.
type Room = [string, string]

function yAxis(name: string, gap: number, room: Room, right = false): Record<string, unknown> {
  return {
    type: 'value',
    name,
    nameLocation: 'middle',
    nameGap: gap,
    scale: true,
    boundaryGap: room,
    position: right ? 'right' : 'left',
    ...(right ? { splitLine: { show: false } } : {}),
  }
}

// TGA: the mass with its steps shaded and the DTG on a second axis. DSC: the heat flow with its
// peaks shaded, their baselines and the glass transition.
export function buildThermalOption(outcome: ThermalOutcome, labels: ThermalLabels): XrdOption {
  const { result } = outcome
  const { temperature } = result
  const tga = result.mode === 'tga' ? result.tga : null
  const dsc = result.mode === 'dsc' ? result.dsc : null
  const series = tga
    ? tgaSeries(temperature, tga, labels)
    : dsc
      ? dscSeries(temperature, dsc, labels)
      : []
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 72, right: tga ? 72 : 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: labels.temperature,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Math.floor(min),
      max: ({ max }: { max: number }) => Math.ceil(max),
    },
    yAxis: tga
      ? [yAxis(labels.massAxis, 48, ['5%', '10%']), yAxis(labels.dtgAxis, 52, ['5%', '35%'], true)]
      : yAxis(labels.heatFlowAxis(dsc?.endo ?? 'down'), 56, ['15%', '20%']),
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(6))
}

function csv(header: string, rows: (number | string | null)[][]): string {
  const lines = rows.map((row) =>
    row.map((cell) => (typeof cell === 'number' ? round(cell) : (cell ?? ''))).join(','),
  )
  return [header, ...lines].join('\n')
}

// The curve as CSV: mass and DTG, or the heat flow, at each temperature.
export function thermalCurveCsv(result: ThermalResult): string {
  const { temperature } = result
  if (result.mode === 'tga' && result.tga) {
    const { mass, dtg } = result.tga
    return csv(
      'temperature_C,mass_percent,dtg_percent_per_C',
      temperature.map((t, index) => [t, mass[index] ?? 0, dtg[index] ?? 0]),
    )
  }
  const flow = result.dsc?.heat_flow ?? []
  return csv(
    'temperature_C,heat_flow_W_g',
    temperature.map((t, index) => [t, flow[index] ?? 0]),
  )
}

// The steps or the peaks as CSV.
export function thermalTableCsv(result: ThermalResult): string {
  if (result.mode === 'tga' && result.tga) {
    return csv(
      'step,start_C,onset_C,peak_C,endset_C,end_C,loss_percent,loss_mg,molar_loss_g_mol,dtg_at_peak_percent_per_C,species',
      result.tga.steps.map((step, index) => [
        index + 1,
        step.start,
        step.onset,
        step.peak,
        step.endset,
        step.end,
        step.loss,
        step.loss_mg,
        step.molar_loss,
        step.rate,
        step.species.join(' or '),
      ]),
    )
  }
  return csv(
    'kind,start_C,onset_C,peak_C,endset_C,end_C,enthalpy_J_g,height_W_g',
    (result.dsc?.peaks ?? []).map((peak) => [
      peak.kind,
      peak.start,
      peak.onset,
      peak.peak,
      peak.endset,
      peak.end,
      peak.enthalpy,
      peak.height,
    ]),
  )
}
