import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, UvVisResult } from '../api'
import i18n from '../i18n'
import { UvVisWorkspace } from './UvVisWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(intensityName: string, value: (index: number) => number): Dataset {
  return {
    filename: 'sample.csv',
    rows: 551,
    columns: [
      { name: 'Wavelength', kind: 'numeric', missing: 0 },
      { name: intensityName, kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 551 }, (_, index) => ({
      Wavelength: 800 - index,
      [intensityName]: value(index),
    })),
  }
}

function makeResult(extra: Partial<UvVisResult> = {}): UvVisResult {
  return {
    y_kind: 'absorbance',
    quantity: 'absorbance',
    wavelength: [250, 450, 664, 800],
    values: [0.3, 0.05, 0.74, 0.01],
    smoothed: [0.3, 0.05, 0.74, 0.01],
    clipped: 0,
    peaks: [
      { position: 292.1, energy: 4.245, height: 0.559, relative_intensity: 75.5, fwhm: 30.5 },
      { position: 663, energy: 1.87, height: 0.74, relative_intensity: 100, fwhm: 48.5 },
    ],
    tauc: {
      transition: 'direct',
      exponent: 2,
      energy: [1.55, 1.87, 2.76, 4.96],
      values: [0, 0.3, 0.01, 1],
      fit: {
        low: 1.8,
        high: 1.85,
        points: 20,
        slope: 3,
        intercept: -5.38,
        r_squared: 0.9919,
        band_gap: 1.794,
        edge_wavelength: 691.2,
        automatic: true,
      },
      baseline: null,
    },
    beer_lambert: {
      wavelength: 663,
      absorbance: 0.74,
      epsilon: 74000,
      path_length: 1,
      concentration: 1e-5,
    },
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['800,0.1'], 'sample.csv', { type: 'text/csv' })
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
  render(<UvVisWorkspace />)

  expect(screen.getByText(/needs a wavelength column/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a solution, analyses it at once and shows its peaks and concentration', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('Absorbance', (index) => (index % 13) / 20)))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<UvVisWorkspace />)

  fireEvent.change(screen.getByLabelText('ε (L mol⁻¹ cm⁻¹)'), { target: { value: '74000' } })
  chooseFile()

  expect(await screen.findByText('c = A / (ε·l) = 10.0 µmol/L')).toBeInTheDocument()
  expect(screen.getByText(/A\(663 nm\) = 0.740/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Spectrum' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Absorbance' })).toHaveAttribute('aria-pressed', 'true')
  // Written E<sub>g</sub> = 1.79 eV.
  expect(screen.getByText(/= 1.79 eV/)).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '663.0' })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/uvvis/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    y_kind: 'absorbance',
    transition: 'direct',
    epsilon: 74000,
    path_length: 1,
    fit_low: null,
    concentration_wavelength: null,
  })
})

it('reads a powder as reflectance, opens the Tauc plot and shows the corrected band gap', async () => {
  const result = makeResult({
    y_kind: 'reflectance_percent',
    quantity: 'kubelka_munk',
    beer_lambert: null,
    clipped: 3,
    tauc: {
      ...makeResult().tauc,
      transition: 'indirect',
      exponent: 0.5,
      fit: { ...makeResult().tauc.fit!, band_gap: 3.007, automatic: false },
      baseline: { low: 2.4, high: 2.9, slope: 0.1, intercept: -0.1, band_gap: 3.263 },
    },
  })
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('%R', (index) => 90 - (index % 40))))
    .mockResolvedValueOnce(reply(makeResult({ y_kind: 'reflectance_percent', beer_lambert: null })))
    .mockResolvedValueOnce(reply(result))
  vi.stubGlobal('fetch', fetchMock)
  render(<UvVisWorkspace />)
  chooseFile()
  await screen.findByText('Peaks (λmax)')

  expect(screen.getByRole('button', { name: 'R (%)' })).toHaveAttribute('aria-pressed', 'true')
  // A reflectance gives no concentration, so its fields are hidden.
  expect(screen.queryByLabelText('ε (L mol⁻¹ cm⁻¹)')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Tauc plot' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Indirect' }))
  fireEvent.change(screen.getByLabelText('Fit from (eV)'), { target: { value: '3.25' } })
  fireEvent.change(screen.getByLabelText('Fit to (eV)'), { target: { value: '3.4' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(
    await screen.findByText('Corrected for absorption below the edge: 3.26 eV'),
  ).toBeInTheDocument()
  expect(screen.getByText(/your range/)).toBeInTheDocument()
  expect(screen.getByText(/3 points could not be measured/)).toBeInTheDocument()
  expect(screen.getByText(/Kubelka–Munk/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    y_kind: 'reflectance_percent',
    transition: 'indirect',
    fit_low: 3.25,
    fit_high: 3.4,
    epsilon: null,
  })
})

it('says when only one end of the fit range is given and when no edge was found', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('A', (index) => (index % 13) / 20)))
    .mockResolvedValueOnce(
      reply(
        makeResult({ peaks: [], beer_lambert: null, tauc: { ...makeResult().tauc, fit: null } }),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<UvVisWorkspace />)
  chooseFile()

  expect(await screen.findByText(/No straight absorption edge was found/)).toBeInTheDocument()
  expect(screen.getByText(/No peaks were found/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Fit from (eV)'), { target: { value: '3.2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/only one end of the fit range/)).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(makeDataset('A', (index) => (index % 13) / 20)))
      .mockResolvedValueOnce(reply(makeResult())),
  )
  render(<UvVisWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('غلظت (بیر–لامبرت)')).toBeInTheDocument()
  expect(screen.getByText(/گذار مستقیم/)).toBeInTheDocument()
})
