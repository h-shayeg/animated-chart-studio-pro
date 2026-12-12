import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, FtirGroup, FtirResult } from '../api'
import i18n from '../i18n'
import { FtirWorkspace } from './FtirWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(intensityName: string, value: (index: number) => number): Dataset {
  return {
    filename: 'ester.csv',
    rows: 1801,
    columns: [
      { name: 'Wavenumber', kind: 'numeric', missing: 0 },
      { name: intensityName, kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 1801 }, (_, index) => ({
      Wavenumber: 4000 - 2 * index,
      [intensityName]: value(index),
    })),
  }
}

function group(id: string, extra: Partial<FtirGroup>): FtirGroup {
  return {
    id,
    bond: 'C=O',
    name_en: id,
    name_fa: id,
    low: 1735,
    high: 1750,
    strength: 'strong',
    shape: 'sharp',
    kind: 'organic',
    ...extra,
  }
}

function makeResult(extra: Partial<FtirResult> = {}): FtirResult {
  return {
    y_kind: 'transmittance_percent',
    wavenumber: [400, 1742, 2360, 4000],
    absorbance: [0, 1, 0.1, 0],
    smoothed: [0, 1, 0.1, 0],
    baseline: [0, 0, 0, 0],
    corrected: [0, 1, 0.1, 0],
    clipped: 0,
    // The server sends the peaks from low to high wavenumbers.
    peaks: [
      {
        position: 1742,
        height: 1,
        relative_intensity: 100,
        fwhm: 28,
        transmittance: 10,
        groups: ['co-ester', 'co-aldehyde'],
      },
      {
        position: 2360,
        height: 0.1,
        relative_intensity: 10,
        fwhm: 18,
        transmittance: 79.4,
        groups: ['co2-air'],
      },
    ],
    groups: [
      group('co-ester', {
        name_en: 'Ester carbonyl',
        name_fa: 'کربونیل استر',
      }),
      group('co-aldehyde', { name_en: 'Aldehyde carbonyl', name_fa: 'کربونیل آلدهید' }),
      group('co2-air', {
        bond: 'O=C=O',
        name_en: 'Carbon dioxide in the air',
        name_fa: 'دی‌اکسید کربن هوا',
        low: 2300,
        high: 2380,
        kind: 'atmosphere',
      }),
    ],
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile() {
  const file = new File(['4000,90'], 'ester.csv', { type: 'text/csv' })
  fireEvent.change(screen.getByLabelText('Data file'), { target: { files: [file] } })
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
  render(<FtirWorkspace />)

  expect(screen.getByText(/needs a wavenumber column/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads the file, analyses it at once and names the groups', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('%T', (index) => 90 - (index % 13))))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<FtirWorkspace />)

  chooseFile()

  const card = (await screen.findByRole('heading', { name: 'Functional groups' })).parentElement!
  expect(within(card).getByText('Ester carbonyl')).toBeInTheDocument()
  expect(within(card).getByText('from the air')).toBeInTheDocument()
  expect(within(card).getByText(/Peaks: 1742/)).toBeInTheDocument()
  expect(screen.getByText(/CO₂ in the air/)).toBeInTheDocument()
  expect(screen.getByText('or: Aldehyde carbonyl')).toBeInTheDocument()
  // The table reads from high to low wavenumbers, as the chart does.
  const rows = screen.getAllByRole('row').slice(1)
  expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual([
    '2360',
    '1742',
  ])
  expect(screen.getByRole('columnheader', { name: 'T (%)' })).toBeInTheDocument()
  expect(screen.getByLabelText('Wavenumber column (cm⁻¹)')).toHaveValue('Wavenumber')
  expect(screen.getByLabelText('Intensity column')).toHaveValue('%T')
  expect(screen.getByRole('button', { name: 'Transmittance (%)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // Analysing is the only call: the groups come with the analysis.
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/ftir/analyze')
  const body = bodyOf(fetchMock.mock.calls[1])
  // The points go out from low to high, whatever order the file has.
  expect((body.wavenumber as number[]).slice(0, 2)).toEqual([400, 402])
  expect(body).toMatchObject({
    y_kind: 'transmittance_percent',
    baseline_method: 'rubberband',
    smoothing_window: 9,
    tolerance: 10,
  })
})

it('guesses absorbance from the file and leaves out the transmittance column', async () => {
  const result = makeResult({
    y_kind: 'absorbance',
    peaks: makeResult().peaks.map((peak) => ({ ...peak, transmittance: null })),
    clipped: 0,
  })
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('Absorbance', (index) => (index % 13) / 20)))
    .mockResolvedValueOnce(reply(result))
  vi.stubGlobal('fetch', fetchMock)
  render(<FtirWorkspace />)

  chooseFile()

  expect(await screen.findByText('Detected peaks')).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({ y_kind: 'absorbance' })
  expect(screen.getByRole('button', { name: 'Absorbance' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('columnheader', { name: 'T (%)' })).not.toBeInTheDocument()
})

it('shows the stiffness only for the smooth baseline and sends the choices', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('%T', (index) => 90 - (index % 13))))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(reply(makeResult({ clipped: 2 })))
  vi.stubGlobal('fetch', fetchMock)
  render(<FtirWorkspace />)
  chooseFile()
  await screen.findByText('Detected peaks')

  expect(screen.queryByLabelText('Baseline stiffness (1–10)')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Smooth (arPLS)' }))
  fireEvent.change(screen.getByLabelText('Baseline stiffness (1–10)'), {
    target: { value: '5' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Transmittance (0–1)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/2 points let no light through/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    baseline_method: 'arpls',
    baseline_smoothness: 5,
    y_kind: 'transmittance',
  })
})

it('says when a field is not a number and when no group fits', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('%T', (index) => 90 - (index % 13))))
    .mockResolvedValueOnce(reply(makeResult({ peaks: [], groups: [] })))
  vi.stubGlobal('fetch', fetchMock)
  render(<FtirWorkspace />)
  chooseFile()

  expect(await screen.findByText(/No group in the table/)).toBeInTheDocument()
  expect(screen.getByText(/No peaks were found/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Group margin (cm⁻¹)'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText('One of the fields is not a valid number.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('names the groups in Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(makeDataset('%T', (index) => 90 - (index % 13))))
      .mockResolvedValueOnce(reply(makeResult())),
  )
  render(<FtirWorkspace />)
  fireEvent.change(screen.getByLabelText('فایل داده'), {
    target: { files: [new File(['4000,90'], 'ester.csv')] },
  })

  await waitFor(() => expect(screen.getAllByText('کربونیل استر').length).toBeGreaterThan(0))
  expect(screen.getByText('یا: کربونیل آلدهید')).toBeInTheDocument()
})
