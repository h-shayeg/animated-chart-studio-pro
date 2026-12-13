import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, PlBand, PlResult } from '../api'
import i18n from '../i18n'
import { PlWorkspace } from './PlWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(): Dataset {
  return {
    filename: 'zno.csv',
    rows: 921,
    columns: [
      { name: 'wavelength_nm', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 921 }, (_, index) => ({
      wavelength_nm: 340 + index / 2,
      counts: 120 + (index % 37),
    })),
  }
}

function band(extra: Partial<PlBand>): PlBand {
  return {
    position: 380.3,
    energy: 3.26,
    height: 8998,
    relative_intensity: 100,
    fwhm: 14,
    fwhm_energy: 0.12,
    area: 1154,
    area_percent: 44.9,
    fitted: true,
    artifact: null,
    ...extra,
  }
}

function makeResult(extra: Partial<PlResult> = {}): PlResult {
  return {
    wavelength: [340, 380, 528, 650, 800],
    despiked: [120, 9100, 1500, 1700, 120],
    spikes: 2,
    smoothed: [120, 9100, 1500, 1700, 120],
    baseline: [120, 120, 120, 120, 120],
    corrected: [0, 8980, 1380, 1580, 0],
    energy: [1.55, 1.91, 2.35, 3.26, 3.65],
    energy_intensity: [0, 1580, 1380, 8980, 0],
    fit_axis: 'energy',
    band_shape: 'gaussian',
    fit: [0, 8980, 1380, 0, 0],
    components: [[0, 8980, 0, 0, 0]],
    fit_energy: [0, 0, 1380, 8980, 0],
    components_energy: [[0, 0, 0, 8980, 0]],
    r_squared: 0.9987,
    bands: [
      band({}),
      band({
        position: 527.7,
        energy: 2.349,
        height: 1357,
        fwhm: 115.5,
        fwhm_energy: 0.508,
        area_percent: 55.1,
      }),
      band({
        position: 650,
        energy: 1.907,
        height: 1584,
        fwhm: 2.2,
        fwhm_energy: 0.006,
        area_percent: 0,
        fitted: false,
        artifact: 'second_order',
      }),
    ],
    integrated: 298807,
    excluded: [[640, 660]],
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['340,120'], 'zno.csv', { type: 'text/csv' })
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
  render(<PlWorkspace />)

  expect(screen.getByText(/needs a wavelength column/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads the file, analyses it at once and shows the main emission and the light', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<PlWorkspace />)

  chooseFile()

  expect(await screen.findByText('380.3 nm · 3.260 eV')).toBeInTheDocument()
  expect(screen.getByText('Width (FWHM) 14.0 nm · 120 meV')).toBeInTheDocument()
  expect(screen.getByText(/2 bands fitted on the energy axis, R² = 0.9987/)).toBeInTheDocument()
  expect(screen.getByText(/Second order of the excitation at 650 nm/)).toBeInTheDocument()
  expect(screen.getByText('2 cosmic-ray spikes were removed.')).toBeInTheDocument()
  expect(screen.getByText('excitation light')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Bands (eV)' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/pl/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    band_shape: 'gaussian',
    fit_axis: 'energy',
    baseline_method: 'offset',
    excitation_wavelength: null,
    despike: false,
  })
})

it('sends the choices and shows only the fields that belong to them', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(
      reply(
        makeResult({
          band_shape: 'none',
          fit: [],
          components: [],
          r_squared: null,
          spikes: 0,
          excluded: [],
          bands: [band({ fitted: false })],
        }),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<PlWorkspace />)
  chooseFile()
  await screen.findByText('Main emission')

  expect(screen.queryByLabelText('Spike threshold')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Baseline stiffness (1–10)')).not.toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('Remove cosmic-ray spikes'))
  fireEvent.click(screen.getByRole('button', { name: 'Smooth (arPLS)' }))
  expect(screen.getByLabelText('Spike threshold')).toBeInTheDocument()
  expect(screen.getByLabelText('Baseline stiffness (1–10)')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Measure only' }))
  // Without a fit there is no axis to fit on.
  expect(screen.queryByRole('button', { name: 'Energy (eV)' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Excitation wavelength (nm)'), {
    target: { value: '325' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/measured on the points, without a fit/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    despike: true,
    baseline_method: 'arpls',
    band_shape: 'none',
    excitation_wavelength: 325,
  })
})

it('says when the fit failed and when no band was found', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(
      reply(
        makeResult({
          fit: [],
          components: [],
          fit_energy: [],
          components_energy: [],
          r_squared: null,
          bands: [band({ fitted: false })],
        }),
      ),
    )
    .mockResolvedValueOnce(
      reply(makeResult({ bands: [], fit: [], components: [], r_squared: null })),
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<PlWorkspace />)
  chooseFile()

  expect(await screen.findByText(/did not converge/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Bands (nm)' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByLabelText('Smallest gap between peaks (nm)'), {
    target: { value: 'x' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))
  expect(await screen.findByText('One of the fields is not a valid number.')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Smallest gap between peaks (nm)'), {
    target: { value: '10' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/No emission band was found/)).toBeInTheDocument()
  expect(screen.getByText('No bands were found.')).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<PlWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('نشر اصلی')).toBeInTheDocument()
  expect(screen.getByText(/مرتبه‌ی دوم برانگیزش/)).toBeInTheDocument()
})
