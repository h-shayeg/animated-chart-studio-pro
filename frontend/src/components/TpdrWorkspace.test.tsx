import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, TpdrResult } from '../api'
import i18n from '../i18n'
import { TpdrWorkspace } from './TpdrWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(filename = 'h2-tpr-cuo.csv'): Dataset {
  return {
    filename,
    rows: 200,
    columns: ['Time (min)', 'Temperature (°C)', 'TCD Signal (mV)'].map((name) => ({
      name,
      kind: 'numeric',
      missing: 0,
    })),
    data: Array.from({ length: 200 }, (_, index) => ({
      'Time (min)': index / 2,
      'Temperature (°C)': 50 + index * 3,
      'TCD Signal (mV)': 2 + Math.exp(-(((index - 60) / 10) ** 2)),
    })),
  }
}

function makeResult(mode: 'tpr' | 'tpd' = 'tpr', calibrated = true): TpdrResult {
  return {
    temperature: [50, 647],
    signal: [2, 2],
    baseline: [2, 2],
    mode,
    temperature_unit: 'c',
    range_start: 50,
    range_end: 647,
    range_temperature: [50, 647],
    corrected: [0, 0],
    peaks: [
      {
        position: 209.97,
        fwhm: 30.1,
        height: 0.47,
        area: 15.006,
        area_time: 90.04,
        share: 35.4,
        amount: calibrated ? 90.04 : null,
        amount_per_gram: calibrated ? 1800.8 : null,
        activation_energy: mode === 'tpd' ? 143.9 : null,
      },
    ],
    components: [[0, 0]],
    fit: [0, 0],
    r_squared: 0.99916,
    total_area: 42.56,
    total_area_time: 255.39,
    total_amount: calibrated ? 255.39 : null,
    total_per_gram: calibrated ? 5107.7 : null,
    shape: 'gaussian',
    heating_rate: 10,
    calibration: calibrated ? 1 : null,
    sample_mass: calibrated ? 50 : null,
    prefactor: 1e13,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['T,s'], 'run.csv', { type: 'text/csv' })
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
  render(<TpdrWorkspace />)

  expect(screen.getByText(/A file whose name says TPD or TPR/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('analyses a TPR run at once and shows the gas taken up and the components', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<TpdrWorkspace />)

  chooseFile()

  expect(await screen.findByText('H2 taken up')).toBeInTheDocument()
  expect(screen.getByText('255.4 µmol')).toBeInTheDocument()
  expect(screen.getByText('5108 µmol/g (5.11 mmol/g)')).toBeInTheDocument()
  expect(screen.getByText('R² 0.9992')).toBeInTheDocument()
  expect(screen.getByText('210.0')).toBeInTheDocument()
  expect(screen.queryByText('Ea (kJ/mol)')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'TPR (reduction)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/tpdr/analyze')
  const body = bodyOf(fetchMock.mock.calls[1])
  expect(body).toMatchObject({ mode: 'tpr', temperature_unit: 'c', positions: null })
  expect((body.temperature as number[])[1]).toBe(53)
})

it('reads a TPD run, sends its settings and shows Redhead energies', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('NH3-TPD zsm5.csv')))
    .mockResolvedValueOnce(reply(makeResult('tpd', false)))
    .mockResolvedValueOnce(reply(makeResult('tpd', false)))
  vi.stubGlobal('fetch', fetchMock)
  render(<TpdrWorkspace />)
  chooseFile()

  expect(await screen.findByText('143.9')).toBeInTheDocument()
  expect(screen.getByText('Give a calibration for µmol.')).toBeInTheDocument()
  expect(screen.getByText(/Redhead’s equation/)).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Start components at'), {
    target: { value: '230, 450' },
  })
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '100' } })
  fireEvent.change(screen.getByLabelText('Prefactor ν (1/s)'), { target: { value: '1e12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Down' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    mode: 'tpd',
    positions: [230, 450],
    range_start: 100,
    prefactor: 1e12,
    invert: true,
  })
})

it('says when a field is not valid', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<TpdrWorkspace />)
  chooseFile()
  await screen.findByText('H2 taken up')

  fireEvent.change(screen.getByLabelText('Start components at'), { target: { value: '210, x' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<TpdrWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('H2 مصرف‌شده')).toBeInTheDocument()
  expect(screen.getByText('مؤلفه‌ها', { selector: 'h3' })).toBeInTheDocument()
})
