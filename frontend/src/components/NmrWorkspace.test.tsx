import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, NmrResult } from '../api'
import i18n from '../i18n'
import { NmrWorkspace } from './NmrWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

const SHIFT = 'Chemical shift (ppm, 400.13 MHz)'
const DATA_LINE =
  '¹H NMR (400 MHz, CDCl3) δ 7.64 (d, J = 16.0 Hz, 1H), 4.25 (q, J = 7.1 Hz, 2H), 1.33 (t, J = 7.1 Hz, 3H).'

function makeDataset(shiftName = SHIFT, from = 10.4, to = -0.6): Dataset {
  return {
    filename: 'cinnamate.jdx',
    rows: 300,
    columns: [
      { name: shiftName, kind: 'numeric', missing: 0 },
      { name: 'Intensity', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 300 }, (_, index) => ({
      [shiftName]: from + ((to - from) * index) / 299,
      Intensity: index % 50 === 0 ? 900 : index % 7,
    })),
  }
}

function makeResult(extra: Partial<NmrResult> = {}): NmrResult {
  return {
    shift: [0, 5, 10],
    intensity: [0, 1, 0],
    baseline: [0, 0, 0],
    nucleus: '1h',
    frequency: 400.13,
    solvent: 'cdcl3',
    reference: 'solvent',
    reference_expected: 7.26,
    reference_found: true,
    offset: -0.025,
    noise: 0.629,
    lines: [],
    signals: [
      {
        shift: 7.64,
        start: 7.6,
        end: 7.68,
        low: 7.62,
        high: 7.66,
        multiplicity: 'd',
        couplings: [15.99],
        lines: 2,
        integral: 3.826,
        count: 1.003,
        rounded: 1,
        concentration: null,
        kind: 'sample',
      },
      {
        shift: 7.26,
        start: 7.24,
        end: 7.28,
        low: 7.26,
        high: 7.26,
        multiplicity: 's',
        couplings: [],
        lines: 1,
        integral: 0.943,
        count: 0.247,
        rounded: 0,
        concentration: null,
        kind: 'solvent',
      },
    ],
    integral_reference: 6.31,
    reference_count: 1,
    auto_count: 1,
    standard_concentration: null,
    max_coupling: 20,
    min_integral: 1,
    data_line: DATA_LINE,
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['##TITLE=x'], 'cinnamate.jdx', { type: 'text/plain' })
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
  render(<NmrWorkspace />)

  expect(screen.getByText(/JCAMP-DX \(.jdx, .dx\) from TopSpin/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a spectrum, takes its frequency and shows the signals and the data line', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<NmrWorkspace />)

  chooseFile()

  expect(await screen.findByTestId('nmr-data-line')).toHaveTextContent(DATA_LINE)
  expect(
    screen.getByText(/Referenced to the solvent’s signal at 7.26 ppm: every shift moved by −0.025/),
  ).toBeInTheDocument()
  expect(screen.getByText(/against the smallest signal, at 6.31 ppm, as 1H/)).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '7.640' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '16.0' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Solvent' })).toBeInTheDocument()
  expect(screen.getByText(/read as first order/)).toBeInTheDocument()
  expect(screen.getByLabelText('Frequency (MHz)')).toHaveValue(400.13)
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/nmr/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    nucleus: '1h',
    shift_unit: 'ppm',
    frequency: 400.13,
    solvent: 'none',
    integral_reference: null,
  })
})

it('takes a carbon spectrum in Hz as such', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset('delta', 22000, -500)))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<NmrWorkspace />)

  chooseFile()

  await screen.findByTestId('nmr-data-line')
  expect(screen.getByRole('button', { name: 'Hz' })).toHaveAttribute('aria-pressed', 'true')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({ shift_unit: 'hz', frequency: 400 })
})

it('sends the solvent, the reference, the integral reference and the standard', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(
      reply(
        makeResult({
          auto_count: null,
          integral_reference: 2.71,
          reference_count: 6,
          standard_concentration: 1,
          signals: [{ ...makeResult().signals[0]!, concentration: 1.5 }],
        }),
      ),
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<NmrWorkspace />)
  chooseFile()
  await screen.findByTestId('nmr-data-line')

  fireEvent.change(screen.getByLabelText('Solvent'), { target: { value: 'd2o' } })
  fireEvent.click(screen.getByRole('button', { name: 'Standard at 0' }))
  fireEvent.click(screen.getByRole('button', { name: '¹³C' }))
  fireEvent.change(screen.getByLabelText('Reference signal (ppm)'), { target: { value: '2.71' } })
  fireEvent.change(screen.getByLabelText('Its nuclei'), { target: { value: '6' } })
  fireEvent.change(screen.getByLabelText('Standard (mM)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Keep' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/against the signal at 2.71 ppm as 6H/)).toBeInTheDocument()
  expect(screen.getByRole('columnheader', { name: 'mM of nuclei' })).toBeInTheDocument()
  expect(screen.getByText(/divide by their number in the molecule/)).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    solvent: 'd2o',
    reference: 'standard',
    nucleus: '13c',
    baseline: 'none',
    integral_reference: 2.71,
    reference_count: 6,
    standard_concentration: 1,
  })
})

it('says when the reference signal is not there or not asked for', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(makeDataset()))
      .mockResolvedValueOnce(reply(makeResult({ reference_found: false, offset: 0 }))),
  )
  render(<NmrWorkspace />)
  chooseFile()

  expect(await screen.findByText(/No signal near 7.26 ppm to reference to/)).toBeInTheDocument()
})

it('says when a field is not valid', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<NmrWorkspace />)
  chooseFile()
  await screen.findByTestId('nmr-data-line')

  fireEvent.change(screen.getByLabelText('Largest J (Hz)'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<NmrWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('سطر داده')).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'حلال' })).toBeInTheDocument()
})
