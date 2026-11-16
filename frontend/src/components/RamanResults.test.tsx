import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { RamanIdentifyResult, RamanResult } from '../api'
import type { ECharts } from '../chart/echartsSetup'
import type { XrdOption } from '../chart/xrd'
import { RamanResults } from './RamanResults'

const mocks = vi.hoisted(() => ({
  exportPicture: vi.fn(),
  chart: null as unknown,
}))

vi.mock('../chart/exportChart', () => ({ exportPicture: mocks.exportPicture }))

// A stand-in for the chart: it hands out whatever chart the test has prepared.
vi.mock('./XrdChart', () => ({
  XrdChart: ({ onReady }: { onReady?: (chart: ECharts | null) => void }) => {
    useEffect(() => {
      if (mocks.chart !== null) onReady?.(mocks.chart as ECharts)
    }, [onReady])
    return null
  },
}))

const carbonResult: RamanResult = {
  shift: [1200, 1350, 1590, 2690, 2900],
  despiked: [300, 1160, 1260, 560, 300],
  spikes: 2,
  smoothed: [300, 1160, 1260, 560, 300],
  baseline: [300, 300, 300, 300, 300],
  corrected: [0, 860, 960, 260, 0],
  fit: [0, 858, 962, 259, 0],
  peaks: [
    {
      position: 1349.7,
      height: 860,
      relative_intensity: 89.2,
      fwhm: 47.6,
      area: 64323,
      fitted: true,
    },
    {
      position: 1590.2,
      height: 964,
      relative_intensity: 100,
      fwhm: 36.8,
      area: 55801,
      fitted: true,
    },
    {
      position: 2689.5,
      height: 262,
      relative_intensity: 27.2,
      fwhm: 57.3,
      area: 23554,
      fitted: false,
    },
  ],
  carbon: {
    d_position: 1349.7,
    g_position: 1590.2,
    d_fwhm: 47.6,
    g_fwhm: 36.8,
    id_ig: 0.89,
    ad_ag: 1.15,
    la: 16.7,
    two_d_position: 2689.5,
    i2d_ig: 0.27,
  },
}

const identification: RamanIdentifyResult = {
  materials: [
    {
      name: 'Disordered carbon',
      formula: 'C',
      score: 0.82,
      matches: [
        { peak_index: 0, reference_shift: 1350, difference: -0.3 },
        { peak_index: 1, reference_shift: 1595, difference: -4.8 },
      ],
      missing: 0,
    },
    { name: 'Graphite', formula: 'C', score: 0.55, matches: [], missing: 1 },
    { name: 'Diamond', formula: 'C', score: 0.41, matches: [], missing: 0 },
  ],
  assignments: [
    { peak_index: 0, material_index: 0 },
    { peak_index: 1, material_index: 0 },
  ],
}

function show(result: RamanResult = carbonResult, found: RamanIdentifyResult | null = null) {
  render(
    <RamanResults
      outcome={{ result, raw: [305, 1170, 1250, 565, 298] }}
      csvName="carbon-raman-peaks.csv"
      pictureName="carbon-raman"
      identification={found}
      identifying={false}
      identifyError={null}
    />,
  )
}

function fakeChart() {
  return {
    getDom: () => ({ clientWidth: 800, clientHeight: 416 }),
    getOption: () => ({ dataZoom: [{ start: 0, end: 100 }] }),
  }
}

beforeEach(() => {
  mocks.exportPicture.mockReset()
  mocks.chart = null
})

afterEach(() => {
  vi.restoreAllMocks()
})

it('shows the carbon bands, the size La and the removed spikes', () => {
  show()

  expect(screen.getByText('Carbon bands')).toBeInTheDocument()
  expect(screen.getByText('16.7 nm')).toBeInTheDocument()
  expect(screen.getByText('1.15')).toBeInTheDocument()
  expect(screen.getByText('2 cosmic-ray spikes were removed.')).toBeInTheDocument()
})

it('names the material and puts its formula next to the peaks it explains', () => {
  show(carbonResult, identification)

  expect(screen.getByText('Disordered carbon (C)')).toBeInTheDocument()
  expect(screen.getByText('Match 82%')).toBeInTheDocument()
  expect(screen.getByText('2 peaks explained')).toBeInTheDocument()
  expect(
    screen.getByText('Other candidates: Graphite (C) 55%, Diamond (C) 41%'),
  ).toBeInTheDocument()
  const rows = within(screen.getByRole('table')).getAllByRole('row')
  expect(within(rows[1]!).getByText('C')).toBeInTheDocument()
  expect(within(rows[3]!).getByText('–')).toBeInTheDocument()
})

it('marks a peak whose band fit did not settle', () => {
  show()

  const rows = within(screen.getByRole('table')).getAllByRole('row')
  expect(within(rows[3]!).getByText('measured')).toBeInTheDocument()
  expect(screen.getByText(/the band fit did not run or did not settle/)).toBeInTheDocument()
})

it('leaves out the carbon card and the spike note for other materials', () => {
  show({ ...carbonResult, carbon: null, spikes: 0 })

  expect(screen.queryByText('Carbon bands')).not.toBeInTheDocument()
  expect(screen.queryByText(/cosmic-ray spike/)).not.toBeInTheDocument()
})

it('says so when no peak was found', () => {
  show({ ...carbonResult, peaks: [], carbon: null })

  expect(screen.getByText(/No peaks were found/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Download peaks (CSV)' })).not.toBeInTheDocument()
})

it('saves the view that is on screen as a picture, with the fitted bands', async () => {
  mocks.chart = fakeChart()
  show()

  fireEvent.click(screen.getByRole('button', { name: 'Baseline removed' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save chart as picture' }))

  await waitFor(() => expect(mocks.exportPicture).toHaveBeenCalledTimes(1))
  const [format, context] = mocks.exportPicture.mock.calls[0] as [
    string,
    { option: XrdOption; title: string },
  ]
  expect(format).toBe('png')
  expect(context.title).toBe('carbon-raman')
  expect(context.option.series.map((series) => series.name)).toEqual([
    'Corrected',
    'Fitted bands',
    'Peaks',
  ])
})
