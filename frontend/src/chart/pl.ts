import type { PlBand, PlResult } from '../api'
import { valueAt } from './raman'
import type { XrdOption, XrdSeries } from './xrd'

// "measured" shows the counts with the dark level or background; "fit" the emission with the
// fitted bands on the wavelength axis; "energy" the same on the photon-energy axis, where the
// bands are fitted by default.
export type PlView = 'measured' | 'fit' | 'energy'

export interface PlLabels {
  raw: string
  smoothed: string
  baseline: string
  corrected: string
  fit: string
  // The name of band n, with {{n}} in it.
  band: (number: number) => string
  bands: string
  light: string
  excluded: string
  wavelength: string
  energy: string
  intensity: string
  intensityEnergy: string
}

export interface PlOutcome {
  result: PlResult
  // The intensity as it was read from the file.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  raw: '#94a3b8',
  smoothed: '#059669',
  baseline: '#f59e0b',
  fit: '#dc2626',
  bands: ['#0ea5e9', '#a855f7', '#f97316', '#14b8a6', '#e11d48', '#84cc16'],
  marker: '#047857',
  light: '#64748b',
  excluded: 'rgba(100, 116, 139, 0.12)',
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

// The excitation light, shaded where it was kept out of the fit.
function excludedAreas(result: PlResult, name: string, onEnergy: boolean) {
  return {
    silent: true,
    itemStyle: { color: COLORS.excluded },
    label: { show: true, position: 'insideTop', formatter: name, fontSize: 10 },
    data: result.excluded.map(([low = 0, high = 0]) =>
      onEnergy
        ? [{ xAxis: 1239.841984 / high }, { xAxis: 1239.841984 / low }]
        : [{ xAxis: low }, { xAxis: high }],
    ),
  }
}

function markers(
  bands: PlBand[],
  xs: number[],
  ys: number[],
  onEnergy: boolean,
  labels: PlLabels,
): XrdSeries[] {
  const at = (band: PlBand) => (onEnergy ? band.energy : band.position)
  const point = (band: PlBand) => ({
    name: onEnergy ? band.energy.toFixed(2) : band.position.toFixed(0),
    value: [at(band), valueAt(xs, ys, at(band))],
  })
  const series = (name: string, chosen: PlBand[], color: string): XrdSeries => ({
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 11,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
    labelLayout: { hideOverlap: true },
    data: chosen.map(point),
  })
  const light = bands.filter((band) => band.artifact !== null)
  const emission = bands.filter((band) => band.artifact === null)
  return [
    series(labels.bands, emission, COLORS.marker),
    ...(light.length > 0 ? [series(labels.light, light, COLORS.light)] : []),
  ]
}

export function buildPlOption(outcome: PlOutcome, view: PlView, labels: PlLabels): XrdOption {
  const { result, raw } = outcome
  let series: XrdSeries[]
  let xName = labels.wavelength
  let yName = labels.intensity
  if (view === 'measured') {
    series = [
      line(labels.raw, result.wavelength, raw, COLORS.raw, 1),
      line(labels.smoothed, result.wavelength, result.smoothed, COLORS.smoothed, 1.6),
      line(labels.baseline, result.wavelength, result.baseline, COLORS.baseline, 1.4, true),
    ]
  } else {
    const onEnergy = view === 'energy'
    const xs = onEnergy ? result.energy : result.wavelength
    const ys = onEnergy ? result.energy_intensity : result.corrected
    const components = onEnergy ? result.components_energy : result.components
    if (onEnergy) {
      xName = labels.energy
      yName = labels.intensityEnergy
    }
    const data = line(labels.corrected, xs, ys, COLORS.smoothed, 1.4)
    if (result.excluded.length > 0) data.markArea = excludedAreas(result, labels.excluded, onEnergy)
    series = [
      data,
      ...components.map((curve, index) =>
        line(
          labels.band(index + 1),
          xs,
          curve,
          COLORS.bands[index % COLORS.bands.length] ?? COLORS.fit,
          1.2,
          true,
        ),
      ),
      ...(components.length > 0
        ? [line(labels.fit, xs, onEnergy ? result.fit_energy : result.fit, COLORS.fit, 1.8)]
        : []),
      ...markers(result.bands, xs, ys, onEnergy, labels),
    ]
  }
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8, type: 'scroll' },
    grid: { left: 64, right: 28, top: 56, bottom: 96 },
    xAxis: {
      type: 'value',
      name: xName,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Number((Math.floor(min * 10) / 10).toFixed(1)),
      max: ({ max }: { max: number }) => Number((Math.ceil(max * 10) / 10).toFixed(1)),
    },
    yAxis: { type: 'value', name: yName, nameLocation: 'middle', nameGap: 48, scale: true },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(4))
}

// The bands as CSV, emission and excitation light alike, with their widths in nm and in meV.
export function plBandsToCsv(bands: PlBand[]): string {
  const header =
    'wavelength_nm,energy_eV,fwhm_nm,fwhm_meV,height,relative_percent,area_percent,fitted,light'
  const rows = bands.map((band) =>
    [
      round(band.position),
      round(band.energy),
      round(band.fwhm),
      round(band.fwhm_energy * 1000),
      round(band.height),
      round(band.relative_intensity),
      round(band.area_percent),
      band.fitted ? 'yes' : 'no',
      band.artifact ?? '',
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

// The emission band that matters most: the tallest one that is not excitation light.
export function mainBand(bands: PlBand[]): PlBand | null {
  const emission = bands.filter((band) => band.artifact === null)
  if (emission.length === 0) return null
  return emission.reduce((best, band) => (band.height > best.height ? band : best))
}
