import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, DscResult, TgaResult, ThermalResult } from '../api'
import i18n from '../i18n'
import { ThermalWorkspace } from './ThermalWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(
  signal = 'Weight (mg)',
  value = (index: number) => 10 - index * 0.01,
): Dataset {
  return {
    filename: 'oxalate.csv',
    rows: 200,
    columns: [
      { name: 'Time (min)', kind: 'numeric', missing: 0 },
      { name: 'Temperature (°C)', kind: 'numeric', missing: 0 },
      { name: signal, kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 200 }, (_, index) => ({
      'Time (min)': index / 10,
      'Temperature (°C)': 30 + index,
      [signal]: value(index),
    })),
  }
}

const TGA: TgaResult = {
  mass: [100, 87.7],
  dtg: [0, 0],
  initial_mass_mg: 10,
  residue: 38.38,
  residue_mg: 3.838,
  residue_molar: 56.08,
  t5: 170.4,
  t10: 192.3,
  t50: null,
  steps: [
    {
      start: 120,
      end: 230,
      onset: 150.9,
      endset: 199.2,
      peak: 175.2,
      rate: 0.5,
      loss: 12.34,
      loss_mg: 1.234,
      molar_loss: 18.04,
      species: ['H2O'],
    },
  ],
  smoothing: 5,
  min_step: 0.5,
  molar_mass: 146.11,
}

const DSC: DscResult = {
  heat_flow: [0, 0.1],
  peaks: [
    {
      kind: 'endo',
      start: 230,
      end: 270,
      onset: 240,
      peak: 250,
      endset: 260,
      height: 0.3,
      enthalpy: 40.08,
      baseline_start: 0,
      baseline_end: 0,
    },
  ],
  glass_transition: null,
  melting_enthalpy: 40.08,
  cold_crystallization_enthalpy: null,
  crystallinity: null,
  heating_rate: 10,
  sample_mass: null,
  endo: 'down',
  reference_enthalpy: null,
  min_enthalpy: 0.5,
}

function makeResult(mode: 'tga' | 'dsc' = 'tga'): ThermalResult {
  return {
    temperature: [30, 229],
    mode,
    temperature_unit: 'c',
    tga: mode === 'tga' ? TGA : null,
    dsc: mode === 'dsc' ? DSC : null,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['T,w'], 'oxalate.csv', { type: 'text/csv' })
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
  render(<ThermalWorkspace />)

  expect(screen.getByText(/needs a temperature column \(°C or K\)/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a TGA run in mg, analyses it at once and shows its steps', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<ThermalWorkspace />)

  chooseFile()

  expect(await screen.findByText('−12.3 %')).toBeInTheDocument()
  expect(screen.getByText('10.000 mg')).toBeInTheDocument()
  expect(screen.getByText('38.38 %')).toBeInTheDocument()
  expect(screen.getByText('56.08 g/mol of 146.11')).toBeInTheDocument()
  expect(screen.getByText('170 °C · 192 °C · not reached')).toBeInTheDocument()
  expect(screen.getByText('H2O')).toBeInTheDocument()
  expect(screen.getByText(/Only gas analysis/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'mg' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Download steps (CSV)' })).toBeInTheDocument()
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/thermal/analyze')
  const body = bodyOf(fetchMock.mock.calls[1])
  expect(body).toMatchObject({ mode: 'tga', mass_unit: 'mg', temperature_unit: 'c' })
  expect((body.temperature as number[])[0]).toBe(30)
  expect((body.signal as number[])[0]).toBe(10)
})

it('reads a DSC run, shows its own settings and sends them', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('Heat Flow (W/g)', (index) => (index % 9) * 0.01)))
    .mockResolvedValueOnce(reply(makeResult('dsc')))
    .mockResolvedValueOnce(reply(makeResult('dsc')))
  vi.stubGlobal('fetch', fetchMock)
  render(<ThermalWorkspace />)
  chooseFile()

  expect(await screen.findByText('Endothermic')).toBeInTheDocument()
  expect(screen.getByText('Not looked for: give a Tg range.')).toBeInTheDocument()
  expect(screen.getByText('Give ΔH of the fully crystalline material.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'DSC (heat flow)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(screen.queryByLabelText('Molar mass (g/mol)')).not.toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Tg range from'), { target: { value: '60' } })
  fireEvent.change(screen.getByLabelText('Tg range to'), { target: { value: '95' } })
  fireEvent.change(screen.getByLabelText('ΔH of 100 % crystal (J/g)'), {
    target: { value: '140' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Up (exo down)' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    mode: 'dsc',
    heat_flow_unit: 'w_g',
    endo: 'up',
    tg_start: 60,
    tg_end: 95,
    reference_enthalpy: 140,
  })
})

it('says when a field is not valid', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<ThermalWorkspace />)
  chooseFile()
  await screen.findByText('−12.3 %')

  fireEvent.change(screen.getByLabelText('Smoothing (°C)'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<ThermalWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('باقی‌مانده')).toBeInTheDocument()
  expect(screen.getByText('پله‌ها')).toBeInTheDocument()
})
