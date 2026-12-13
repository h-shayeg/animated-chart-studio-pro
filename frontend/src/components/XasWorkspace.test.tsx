import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, XasResult } from '../api'
import i18n from '../i18n'
import { XasWorkspace } from './XasWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(energyName = 'energy', start = 8800, step = 2): Dataset {
  return {
    filename: 'cu-foil.csv',
    rows: 400,
    columns: [
      { name: energyName, kind: 'numeric', missing: 0 },
      { name: 'mu', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 400 }, (_, index) => ({
      [energyName]: start + index * step,
      mu: index < 90 ? 0.3 : 1.3 + (index % 7) * 0.01,
    })),
  }
}

function makeResult(extra: Partial<XasResult> = {}): XasResult {
  return {
    energy: [8900, 8979, 9100],
    mu: [0.3, 0.8, 1.3],
    derivative: [0, 1, 0],
    pre_edge: [0.3, 0.3, 0.3],
    post_edge: [1.3, 1.3, 1.3],
    normalized: [0, 0.5, 1],
    flattened: [0, 0.5, 1],
    e0: 8978.86,
    e0_found: true,
    edge_step: 0.9776,
    white_line_energy: 8989.3,
    white_line_height: 1.4,
    edges: [
      { element: 'Cu', edge: 'K', energy: 8978.9, shift: -0.04 },
      { element: 'Hf', edge: 'L2', energy: 9561.4, shift: -10 },
    ],
    pre1: -150,
    pre2: -30,
    norm1: 100,
    norm2: 742.2,
    normalization_order: 2,
    exafs: true,
    background: [],
    k: [0, 0.05],
    chi: [0, 0.1],
    chi_weighted: [0, 0.0003],
    window: [0, 1],
    r: [0, 2.2],
    chir_magnitude: [0.1, 4.7],
    chir_real: [0.1, -3],
    chir_imaginary: [0, 2],
    peaks: [
      { r: 2.205, magnitude: 4.675 },
      { r: 3.274, magnitude: 0.874 },
    ],
    rbkg: 1,
    kweight: 2,
    kmin: 2,
    kmax: 13.95,
    dk: 1,
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['energy,mu'], 'cu-foil.csv', { type: 'text/csv' })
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
  render(<XasWorkspace />)

  expect(
    screen.getByText(/needs an energy column \(eV or keV\) and a μ\(E\) column/),
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a spectrum, analyses it at once and shows the edge and the EXAFS', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<XasWorkspace />)

  chooseFile()

  expect(await screen.findByText(/Cu K edge \(8978.9 eV\), E0 0.0 eV from it/)).toBeInTheDocument()
  expect(screen.getByText('8978.9 eV')).toBeInTheDocument()
  expect(screen.getByText('0.9776')).toBeInTheDocument()
  expect(screen.getByText('8989.3 eV, 1.40 times the step')).toBeInTheDocument()
  expect(screen.getByText(/Also near: Hf L2/)).toBeInTheDocument()
  expect(screen.getByText('2.21')).toBeInTheDocument()
  expect(screen.getByText(/not corrected for the phase shift/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Normalized' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: '|χ(R)|' }))
  expect(screen.getByRole('button', { name: '|χ(R)|' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/xas/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    energy_unit: 'ev',
    e0: null,
    kweight: 2,
    normalization_order: null,
  })
})

it('reads energies in keV as such', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('E', 8.8, 0.002)))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<XasWorkspace />)

  chooseFile()

  await screen.findByText(/Cu K edge/)
  expect(screen.getByRole('button', { name: 'keV' })).toHaveAttribute('aria-pressed', 'true')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({ energy_unit: 'kev' })
})

it('sends a typed E0, the ranges and the choices', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(reply(makeResult({ e0: 8981, e0_found: false })))
  vi.stubGlobal('fetch', fetchMock)
  render(<XasWorkspace />)
  chooseFile()
  await screen.findByText(/Cu K edge/)

  fireEvent.change(screen.getByLabelText('E0 (eV)'), { target: { value: '8981' } })
  fireEvent.change(screen.getByLabelText('k to (Å⁻¹)'), { target: { value: '12' } })
  fireEvent.click(screen.getByRole('button', { name: 'k³' }))
  fireEvent.click(screen.getByRole('button', { name: 'Linear' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText('as typed')).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    e0: 8981,
    kmax: 12,
    kweight: 3,
    normalization_order: 1,
  })
})

it('says when there is no EXAFS and no element at the edge', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult({ exafs: false, edges: [], peaks: [] })))
  vi.stubGlobal('fetch', fetchMock)
  render(<XasWorkspace />)
  chooseFile()

  expect(await screen.findByText(/The data stop too soon above the edge/)).toBeInTheDocument()
  expect(screen.getByText(/No element has an edge within 25 eV/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '|χ(R)|' })).not.toBeInTheDocument()
})

it('says when a field is not valid', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<XasWorkspace />)
  chooseFile()
  await screen.findByText(/Cu K edge/)

  fireEvent.change(screen.getByLabelText('Rbkg (Å)'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<XasWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('پله‌ی لبه')).toBeInTheDocument()
  expect(screen.getByText(/لبه‌ی K عنصر Cu/)).toBeInTheDocument()
})
