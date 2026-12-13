import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, XpsComponent, XpsElement, XpsResult } from '../api'
import i18n from '../i18n'
import { XpsWorkspace } from './XpsWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(points = 2701, step = 0.5): Dataset {
  return {
    filename: 'tio2.csv',
    rows: points,
    columns: [
      { name: 'binding_energy_eV', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: points }, (_, index) => ({
      binding_energy_eV: 1350 - index * step,
      counts: 1000 + (index % 37),
    })),
  }
}

function element(extra: Partial<XpsElement>): XpsElement {
  return {
    symbol: 'Ti',
    line: '2p',
    main: '2p3/2',
    rsf: 7.9107,
    sensitivity: 6.75,
    window: [454.7, 470.6],
    area: 125000,
    atomic_percent: 22.4,
    background: [],
    lines: [{ line: '2p', main: '2p3/2', be: 458.3, observed: 458.71 }],
    found: true,
    overlaps: [],
    ...extra,
  }
}

function makeSurvey(extra: Partial<XpsResult> = {}): XpsResult {
  return {
    mode: 'survey',
    source: 'al',
    photon_energy: 1486.6,
    energy: [0, 500, 1350],
    intensity: [1000, 1500, 2000],
    smoothed: [1000, 1500, 2000],
    background: [900, 1400, 1900],
    charge_reference: 'auto',
    c1s_position: 287.13,
    shift: -2.33,
    peaks: [
      { position: 458.71, height: 30000, fwhm: 1.7, label: 'Ti 2p3/2' },
      { position: 466.7, height: 900, fwhm: 2.4, label: null },
    ],
    elements: [
      element({}),
      element({
        symbol: 'O',
        line: '1s',
        main: '1s',
        rsf: 2.9308,
        atomic_percent: 51.8,
        lines: [{ line: '1s', main: '1s', be: 531.6, observed: 530.07 }],
        overlaps: ['Sb'],
      }),
      element({
        symbol: 'Sb',
        line: '3d',
        main: '3d5/2',
        atomic_percent: 0.4,
        found: false,
        overlaps: ['O'],
      }),
    ],
    ke_exponent: 0.6,
    fit: [],
    components: [],
    bands: [],
    r_squared: null,
    lorentzian_percent: 30,
    region: null,
    ...extra,
  }
}

const COMPONENT: XpsComponent = {
  center: 284.77,
  height: 14000,
  fwhm: 1.12,
  area: 16000,
  area_percent: 63.3,
  states: [
    {
      element: 'C',
      line: '1s',
      label: 'C–C, C–H',
      kind: 'group',
      be: 284.8,
      low: 284.8,
      high: 284.8,
      delta: -0.03,
    },
  ],
}

function makeRegion(extra: Partial<XpsResult> = {}): XpsResult {
  return makeSurvey({
    mode: 'region',
    peaks: [],
    elements: [],
    fit: [1000, 15000, 2000],
    components: [[1000, 14900, 2000]],
    bands: [COMPONENT, { ...COMPONENT, center: 286.27, area_percent: 36.7, states: [] }],
    r_squared: 0.9987,
    region: 'C 1s',
    ...extra,
  })
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['1350,1000'], 'tio2.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } })
}

function bodyOf(call: unknown): Record<string, unknown> {
  const [, init] = call as [string, RequestInit]
  return JSON.parse(init.body as string) as Record<string, unknown>
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
})

it('asks for data before anything else', () => {
  render(<XpsWorkspace />)

  expect(screen.getByText(/needs an energy column/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a survey, analyses it at once and shows the composition', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeSurvey()))
  vi.stubGlobal('fetch', fetchMock)
  render(<XpsWorkspace />)

  chooseFile()

  expect(await screen.findByText('Composition')).toBeInTheDocument()
  expect(screen.getByText('22.4')).toBeInTheDocument()
  expect(screen.getByText('51.8')).toBeInTheDocument()
  expect(screen.getByText(/moved by −2.33 eV/)).toBeInTheDocument()
  expect(screen.getByText('asked for, not found')).toBeInTheDocument()
  expect(screen.getByText(/O shares part of its window with Sb/)).toBeInTheDocument()
  expect(screen.getByText(/Peaks no line explains \(eV\): 466.7/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Survey' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/xps/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    mode: 'survey',
    energy_axis: 'binding',
    charge_reference: 'auto',
    background: 'shirley',
    elements: null,
  })
})

it('reads a narrow scan as a region and shows its components and states', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(160, 0.1)))
    .mockResolvedValueOnce(reply(makeRegion()))
  vi.stubGlobal('fetch', fetchMock)
  render(<XpsWorkspace />)

  chooseFile()

  expect(await screen.findByText('C 1s region · Components')).toBeInTheDocument()
  expect(screen.getByText(/2 components, GL\(30\) shape, R² = 0.9987/)).toBeInTheDocument()
  expect(screen.getByText('C–C, C–H (C 1s, 284.8 eV)')).toBeInTheDocument()
  expect(screen.getByText('none nearby')).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({ mode: 'region', positions: null })
  // A region has components, not elements.
  expect(screen.queryByLabelText('Elements')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Component positions (eV)')).toBeInTheDocument()
})

it('sends the choices and the typed lists', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeSurvey()))
    .mockResolvedValueOnce(reply(makeSurvey({ c1s_position: 287.6, charge_reference: 'manual' })))
  vi.stubGlobal('fetch', fetchMock)
  render(<XpsWorkspace />)
  chooseFile()
  await screen.findByText('Composition')

  expect(screen.queryByLabelText('Measured C 1s (eV)')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Type C 1s' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  // A manual correction needs the measured C 1s.
  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Measured C 1s (eV)'), { target: { value: '287.6' } })
  fireEvent.change(screen.getByLabelText('Elements'), { target: { value: 'ti, o' } })
  fireEvent.click(screen.getByRole('button', { name: 'Mg Kα' }))
  fireEvent.click(screen.getByRole('button', { name: 'Linear' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/C 1s was measured at 287.60 eV/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    charge_reference: 'manual',
    c1s_measured: 287.6,
    elements: ['Ti', 'O'],
    source: 'mg',
    background: 'linear',
  })
})

it('says when nothing was found and when C 1s is not in the scan', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(160, 0.1)))
    .mockResolvedValueOnce(
      reply(
        makeRegion({
          bands: [],
          components: [],
          fit: [],
          r_squared: null,
          region: null,
          c1s_position: null,
          shift: 0,
        }),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<XpsWorkspace />)
  chooseFile()

  expect(await screen.findByText(/No component was found/)).toBeInTheDocument()
  expect(screen.getByText('This region · Components')).toBeInTheDocument()
  expect(screen.getByText(/No C 1s peak is in this scan/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeSurvey())),
  )
  render(<XpsWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('ترکیب')).toBeInTheDocument()
  expect(screen.getByText('خواسته‌شده، یافت نشد')).toBeInTheDocument()
})
