import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, RamanIdentifyResult, RamanResult } from '../api'
import { RamanWorkspace } from './RamanWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(rows: number): Dataset {
  return {
    filename: 'anatase.txt',
    rows,
    columns: [
      { name: 'Column 1', kind: 'numeric', missing: 0 },
      { name: 'Column 2', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: rows }, (_, index) => ({
      'Column 1': 80 + index,
      'Column 2': 500 + (index % 11) * 30,
    })),
  }
}

const result: RamanResult = {
  shift: [80, 144, 900],
  despiked: [500, 8000, 600],
  spikes: 0,
  smoothed: [500, 8000, 600],
  baseline: [500, 520, 600],
  corrected: [0, 7480, 0],
  fit: [0, 7470, 0],
  peaks: [
    { position: 144, height: 7480, relative_intensity: 100, fwhm: 9.9, area: 116300, fitted: true },
  ],
  carbon: null,
}

const identification: RamanIdentifyResult = {
  materials: [
    {
      name: 'Anatase',
      formula: 'TiO2',
      score: 1,
      matches: [{ peak_index: 0, reference_shift: 144, difference: 0 }],
      missing: 0,
    },
  ],
  assignments: [{ peak_index: 0, material_index: 0 }],
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile() {
  const file = new File(['80 500'], 'anatase.txt', { type: 'text/plain' })
  fireEvent.change(screen.getByLabelText('Data file'), { target: { files: [file] } })
}

function bodyOf(call: unknown): Record<string, unknown> {
  const [, init] = call as [string, RequestInit]
  return JSON.parse(init.body as string) as Record<string, unknown>
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('asks for data before anything else', () => {
  render(<RamanWorkspace />)

  expect(screen.getByText(/needs a Raman shift column/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads the file, analyses it at once and names the material', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(400)))
    .mockResolvedValueOnce(reply(result))
    .mockResolvedValueOnce(reply(identification))
  vi.stubGlobal('fetch', fetchMock)
  render(<RamanWorkspace />)

  chooseFile()

  expect(await screen.findByText('Anatase (TiO2)')).toBeInTheDocument()
  expect(screen.getByText('144.0')).toBeInTheDocument()
  expect(screen.getByText('1 peak explained')).toBeInTheDocument()
  expect(screen.getByLabelText('Raman shift column (cm⁻¹)')).toHaveValue('Column 1')
  expect(screen.getByLabelText('Intensity column')).toHaveValue('Column 2')
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/raman/analyze')
  const analyzeBody = bodyOf(fetchMock.mock.calls[1])
  expect((analyzeBody.shift as number[]).slice(0, 2)).toEqual([80, 81])
  expect(analyzeBody).toMatchObject({
    laser_wavelength: 532,
    baseline_method: 'arpls',
    despike: false,
    peak_shape: 'lorentzian',
  })
  expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/v1/raman/identify')
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    shift_min: 80,
    shift_max: 900,
    tolerance: 10,
  })
})

it('shows only the fields that belong to the chosen methods and sends the choices', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(400)))
    .mockResolvedValueOnce(reply(result))
    .mockResolvedValueOnce(reply(identification))
    .mockResolvedValueOnce(reply(result))
    .mockResolvedValueOnce(reply(identification))
  vi.stubGlobal('fetch', fetchMock)
  render(<RamanWorkspace />)

  expect(screen.getByLabelText('Baseline stiffness (1–10)')).toBeInTheDocument()
  expect(screen.queryByLabelText('Baseline width (cm⁻¹)')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Spike threshold')).not.toBeInTheDocument()

  chooseFile()
  await screen.findByText('Anatase (TiO2)')
  fireEvent.click(screen.getByRole('button', { name: 'Window (SNIP)' }))
  fireEvent.click(screen.getByLabelText('Remove cosmic-ray spikes'))
  fireEvent.click(screen.getByRole('button', { name: 'Measure only' }))

  expect(screen.queryByLabelText('Baseline stiffness (1–10)')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Baseline width (cm⁻¹)'), { target: { value: '200' } })
  fireEvent.change(screen.getByLabelText('Spike threshold'), { target: { value: '12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(5))
  expect(bodyOf(fetchMock.mock.calls[3])).toMatchObject({
    baseline_method: 'snip',
    baseline_window: 200,
    despike: true,
    despike_threshold: 12,
    peak_shape: 'none',
  })
})

it('does not analyse when a field is not a number', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(400)))
    .mockResolvedValueOnce(reply(result))
    .mockResolvedValueOnce(reply(identification))
  vi.stubGlobal('fetch', fetchMock)
  render(<RamanWorkspace />)

  chooseFile()
  await screen.findByText('Anatase (TiO2)')
  fireEvent.change(screen.getByLabelText('Laser wavelength (nm)'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('not a valid number')
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

it('keeps the peaks and says so when the material cannot be identified', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset(400)))
    .mockResolvedValueOnce(reply(result))
    .mockResolvedValueOnce(reply({ materials: [], assignments: [] }))
  vi.stubGlobal('fetch', fetchMock)
  render(<RamanWorkspace />)

  chooseFile()

  expect(await screen.findByText(/No material in the library matches/)).toBeInTheDocument()
  expect(screen.getByText('144.0')).toBeInTheDocument()
})

it('explains what is wrong with data that is not a Raman spectrum and does not analyse it', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(reply(makeDataset(10)))
  vi.stubGlobal('fetch', fetchMock)
  render(<RamanWorkspace />)

  chooseFile()

  expect(await screen.findByRole('alert')).toHaveTextContent('at least 30')
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('shows the message of the server when the analysis fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(makeDataset(400)))
      .mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: () => Promise.resolve({ detail: 'The Raman shift repeats a value.' }),
      }),
  )
  render(<RamanWorkspace />)

  chooseFile()

  expect(await screen.findByRole('alert')).toHaveTextContent('The Raman shift repeats a value.')
})
