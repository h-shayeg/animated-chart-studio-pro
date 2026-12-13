import type { TaucResult, UvVisPeak, UvVisResult } from '../api'
import type { XrdOption, XrdSeries } from './xrd'

// "measured" shows the data in the unit of the file; "spectrum" the absorbance or F(R) that is
// analysed, with its peaks; "tauc" the Tauc plot against photon energy, with the band gap.
export type UvVisView = 'measured' | 'spectrum' | 'tauc'

export interface UvVisLabels {
  raw: string
  smoothed: string
  peaks: string
  fit: string
  baseline: string
  bandGap: string
  wavelength: string
  energy: string
  // The y axis of each view.
  measured: string
  spectrum: string
  tauc: string
}

export interface UvVisOutcome {
  result: UvVisResult
  // The intensity as it was read from the file, in its own unit.
  raw: number[]
}

const ANIMATION_MS = 1200
const COLORS = {
  raw: '#94a3b8',
  smoothed: '#7c3aed',
  peaks: '#db2777',
  fit: '#dc2626',
  baseline: '#f59e0b',
}

function line(
  name: string,
  points: number[][],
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

function pairs(xs: number[], ys: number[]): number[][] {
  return xs.map((x, index) => [x, ys[index] ?? 0])
}

function peakSeries(peaks: UvVisPeak[], name: string): XrdSeries {
  return {
    type: 'scatter',
    name,
    symbol: 'triangle',
    symbolSize: 11,
    symbolRotate: 180,
    z: 10,
    itemStyle: { color: COLORS.peaks },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 11 },
    labelLayout: { hideOverlap: true },
    data: peaks.map((peak) => ({
      name: peak.position.toFixed(0),
      value: [peak.position, peak.height],
    })),
  }
}

// The Tauc line from where it meets zero to a little past its last point, the baseline from its
// first point to where it meets the Tauc line, and a marker at the band gap.
function taucSeries(tauc: TaucResult, labels: UvVisLabels): XrdSeries[] {
  const { fit, baseline } = tauc
  if (!fit) return []
  const end = fit.high + 0.25 * (fit.high - fit.band_gap)
  const series: XrdSeries[] = [
    line(
      labels.fit,
      [
        [fit.band_gap, 0],
        [end, fit.slope * end + fit.intercept],
      ],
      COLORS.fit,
      2,
    ),
  ]
  let gap = fit.band_gap
  if (baseline) {
    gap = baseline.band_gap
    series.push(
      line(
        labels.baseline,
        [
          [baseline.low, baseline.slope * baseline.low + baseline.intercept],
          [gap, baseline.slope * gap + baseline.intercept],
        ],
        COLORS.baseline,
        2,
        true,
      ),
    )
  }
  const height = baseline ? baseline.slope * gap + baseline.intercept : 0
  series.push({
    type: 'scatter',
    name: labels.bandGap,
    symbol: 'circle',
    symbolSize: 10,
    z: 11,
    itemStyle: { color: COLORS.fit },
    label: { show: true, position: 'top', formatter: '{b}', fontSize: 12, fontWeight: 'bold' },
    data: [{ name: `${gap.toFixed(2)} eV`, value: [gap, height] }],
  })
  return series
}

export function buildUvVisOption(
  outcome: UvVisOutcome,
  view: UvVisView,
  labels: UvVisLabels,
): XrdOption {
  const { result, raw } = outcome
  let series: XrdSeries[]
  let step = 1
  let xName = labels.wavelength
  let yName = labels.spectrum
  if (view === 'measured') {
    yName = labels.measured
    series = [line(labels.raw, pairs(result.wavelength, raw), COLORS.raw, 1.4)]
  } else if (view === 'spectrum') {
    series = [
      line(labels.raw, pairs(result.wavelength, result.values), COLORS.raw, 1),
      line(labels.smoothed, pairs(result.wavelength, result.smoothed), COLORS.smoothed, 1.6),
      peakSeries(result.peaks, labels.peaks),
    ]
  } else {
    step = 0.1
    xName = labels.energy
    yName = labels.tauc
    series = [
      line(labels.smoothed, pairs(result.tauc.energy, result.tauc.values), COLORS.smoothed, 1.6),
      ...taucSeries(result.tauc, labels),
    ]
  }
  return {
    backgroundColor: 'transparent',
    animationDuration: ANIMATION_MS,
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
    legend: { top: 8 },
    grid: { left: 64, right: 28, top: 56, bottom: 96 },
    // The measured range, its ends rounded to a tenth of an electronvolt or a whole nanometre.
    xAxis: {
      type: 'value',
      name: xName,
      nameLocation: 'middle',
      nameGap: 30,
      min: ({ min }: { min: number }) => Number((Math.floor(min / step) * step).toFixed(1)),
      max: ({ max }: { max: number }) => Number((Math.ceil(max / step) * step).toFixed(1)),
    },
    yAxis: {
      type: 'value',
      name: yName,
      nameLocation: 'middle',
      nameGap: 48,
      scale: view !== 'tauc',
    },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 22, bottom: 28 }],
    series,
  }
}

function round(value: number): number {
  return Number(value.toFixed(5))
}

// The peaks as CSV: wavelength, photon energy, height, relative height and width.
export function uvvisPeaksToCsv(peaks: UvVisPeak[], quantity: UvVisResult['quantity']): string {
  const header = `wavelength_nm,energy_eV,${quantity},relative_percent,fwhm_nm`
  const rows = peaks.map((peak) =>
    [peak.position, peak.energy, peak.height, peak.relative_intensity, peak.fwhm]
      .map(round)
      .join(','),
  )
  return [header, ...rows].join('\n')
}

// The Tauc plot as CSV, with the fitted line and the baseline where they are drawn.
export function taucToCsv(tauc: TaucResult): string {
  const { fit, baseline } = tauc
  const header = `energy_eV,tauc_${tauc.transition},line,baseline`
  const rows = tauc.energy.map((energy, index) => {
    const onLine = fit && energy >= fit.band_gap ? round(fit.slope * energy + fit.intercept) : ''
    const onBaseline =
      baseline && energy >= baseline.low && energy <= baseline.band_gap
        ? round(baseline.slope * energy + baseline.intercept)
        : ''
    return [round(energy), round(tauc.values[index] ?? 0), onLine, onBaseline].join(',')
  })
  return [header, ...rows].join('\n')
}

// A concentration in the unit that keeps it readable: mol/L, mmol/L or µmol/L.
export function formatConcentration(value: number): string {
  const size = Math.abs(value)
  if (size >= 0.1) return `${value.toPrecision(3)} mol/L`
  if (size >= 1e-4) return `${(value * 1e3).toPrecision(3)} mmol/L`
  return `${(value * 1e6).toPrecision(3)} µmol/L`
}
