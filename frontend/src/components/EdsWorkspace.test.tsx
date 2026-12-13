import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, EdsElement, EdsResult } from '../api'
import i18n from '../i18n'
import { EdsWorkspace } from './EdsWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(name = 'Energy (keV)', step = 0.01): Dataset {
  return {
    filename: 'catalyst.msa',
    rows: 2048,
    columns: [
      { name, kind: 'numeric', missing: 0 },
      { name: 'Counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 2048 }, (_, index) => ({
      [name]: index * step,
      Counts: 100 + (index % 37),
    })),
  }
}

function element(extra: Partial<EdsElement>): EdsElement {
  return {
    symbol: 'Cu',
    family: 'K',
    line: 'Kα1',
    energy: 8.0478,
    counts: 500000,
    error: 900,
    overvoltage: 2.227,
    absorption: 0.98,
    weight_percent: 41.8,
    atomic_percent: 21.9,
    atomic_error: 0.04,
    detected: true,
    found: true,
    curve: [],
    ...extra,
  }
}

function makeResult(extra: Partial<EdsResult> = {}): EdsResult {
  return {
    energy: [0.5, 8, 9],
    counts: [10, 100, 10],
    smoothed: [10, 100, 10],
    background: [5, 6, 7],
    fit: [10, 100, 10],
    r_squared: 0.99997,
    peaks: [
      { energy: 8.04, height: 990, fwhm: 0.15, label: 'Cu Kα1', artifact: false },
      { energy: 6.3, height: 30, fwhm: 0.13, label: 'Escape of Cu Kα1', artifact: true },
      { energy: 3.69, height: 25, fwhm: 0.1, label: null, artifact: false },
    ],
    elements: [
      element({}),
      element({
        symbol: 'O',
        line: 'Kα1',
        energy: 0.5249,
        weight_percent: 26.5,
        atomic_percent: 55.1,
      }),
      element({
        symbol: 'Fe',
        weight_percent: 0.1,
        atomic_percent: 0.1,
        found: false,
        detected: false,
      }),
    ],
    beam_energy: 20,
    resolution: 130.2,
    takeoff_angle: 35,
    energy_offset: -20,
    energy_gain: 1,
    calibrated: true,
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['#FORMAT : EMSA'], 'catalyst.msa', { type: 'text/plain' })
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

it('asks for data before anything else, and takes EMSA files', () => {
  render(<EdsWorkspace />)

  expect(screen.getByText(/EMSA file your EDS software exports/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
  expect(screen.getByLabelText('Data file').getAttribute('accept')).toContain('.msa')
})

it('reads a spectrum, analyses it at once and shows the composition', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<EdsWorkspace />)

  chooseFile()

  expect(await screen.findByText('Composition')).toBeInTheDocument()
  expect(screen.getByText('41.8')).toBeInTheDocument()
  expect(screen.getByText('55.1')).toBeInTheDocument()
  expect(screen.getByText(/moved by −20.0 eV/)).toBeInTheDocument()
  expect(screen.getByText(/R² = 1.0000/)).toBeInTheDocument()
  expect(screen.getByText('asked for, not found')).toBeInTheDocument()
  expect(screen.getByText('below 3σ')).toBeInTheDocument()
  expect(screen.getByText(/Peaks no line explains \(keV\): 3.69/)).toBeInTheDocument()
  expect(screen.getByText(/Escape peaks/)).toBeInTheDocument()
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/eds/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    energy_unit: 'kev',
    beam_energy: 15,
    resolution: 130,
    calibrate: true,
    elements: null,
  })
})

it('reads energies in eV as such', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('Energy (eV)', 10)))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<EdsWorkspace />)

  chooseFile()

  await screen.findByText('Composition')
  expect(screen.getByRole('button', { name: 'eV' })).toHaveAttribute('aria-pressed', 'true')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({ energy_unit: 'ev' })
})

it('sends the beam, the elements and the calibration choice', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(reply(makeResult({ calibrated: false, energy_offset: 0 })))
  vi.stubGlobal('fetch', fetchMock)
  render(<EdsWorkspace />)
  chooseFile()
  await screen.findByText('Composition')

  fireEvent.change(screen.getByLabelText('Beam energy (kV)'), { target: { value: '20' } })
  fireEvent.change(screen.getByLabelText('Elements'), { target: { value: 'cu, zn, o' } })
  fireEvent.click(screen.getByRole('button', { name: 'Keep as given' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/are as given/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    beam_energy: 20,
    elements: ['Cu', 'Zn', 'O'],
    calibrate: false,
  })
})

it('says when a field is not valid and when nothing was found', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult({ elements: [], peaks: [], r_squared: null })))
  vi.stubGlobal('fetch', fetchMock)
  render(<EdsWorkspace />)
  chooseFile()

  expect(await screen.findByText(/No element was found/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Elements'), { target: { value: 'Cu, 12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<EdsWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('ترکیب')).toBeInTheDocument()
  expect(screen.getByText('زیر 3σ')).toBeInTheDocument()
})
