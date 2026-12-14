import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import type { Dataset, MsResult } from '../api'
import i18n from '../i18n'
import { MsWorkspace } from './MsWorkspace'

// The chart itself is covered by the tests of the option builder, so it is left out here.
vi.mock('./XrdChart', () => ({ XrdChart: () => null }))

function makeDataset(): Dataset {
  return {
    filename: 'run.mzML',
    rows: 3,
    columns: [
      { name: 'm/z', kind: 'numeric', missing: 0 },
      { name: 'Intensity (scan 2 of 3)', kind: 'numeric', missing: 0 },
    ],
    data: [
      { 'm/z': 195.08, 'Intensity (scan 2 of 3)': 0 },
      { 'm/z': 195.0879, 'Intensity (scan 2 of 3)': 1000 },
      { 'm/z': 195.1, 'Intensity (scan 2 of 3)': 0 },
    ],
  }
}

function adduct(name: string, found: boolean, mz: number) {
  return {
    name,
    charge: 1,
    mz,
    pattern: [
      {
        mz,
        relative: 1,
        observed_mz: found ? mz + 0.0003 : null,
        observed_relative: found ? 1 : null,
        error_ppm: found ? 1.5 : null,
      },
    ],
    found,
    error_ppm: found ? 1.5 : null,
    score: found ? 0.97 : null,
    intensity: found ? 1000 : null,
  }
}

function makeResult(extra: Partial<MsResult> = {}): MsResult {
  return {
    mz: [195.08, 195.0879, 195.1],
    intensity: [0, 1000, 0],
    mode: 'profile',
    polarity: 'positive',
    floor: 5,
    base_mz: 195.0879,
    base_intensity: 1000,
    peaks: [
      {
        mz: 195.0879,
        intensity: 1000,
        relative: 100,
        width: 0.0065,
        resolution: 30013,
        charge: 1,
        cluster: 0,
      },
    ],
    found: 19,
    clusters: [{ mz: 296.0244, charge: 1, peaks: 5, intensity: 900, halogens: 'Cl2' }],
    neutral_masses: [
      {
        mass: 194.0807,
        ions: [
          { name: '[M+H]+', mz: 195.0879, intensity: 1000 },
          { name: '[M+Na]+', mz: 217.0699, intensity: 350 },
        ],
      },
    ],
    formula: null,
    tolerance: 10,
    tolerance_unit: 'ppm',
    min_intensity: 1,
    max_charge: 3,
    ...extra,
  }
}

function reply(body: unknown) {
  return { ok: true, json: () => Promise.resolve(body) }
}

function chooseFile(label = 'Data file') {
  const file = new File(['<mzML/>'], 'run.mzML', { type: 'text/plain' })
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
  render(<MsWorkspace />)

  expect(screen.getByText(/mzML \(from msconvert/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('reads a spectrum, analyses it at once and shows the peaks, clusters and neutral masses', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
  vi.stubGlobal('fetch', fetchMock)
  render(<MsWorkspace />)

  chooseFile()

  expect(await screen.findByText('Base peak: m/z 195.0879')).toBeInTheDocument()
  expect(screen.getByText('Resolution at the base peak: 30,013')).toBeInTheDocument()
  expect(screen.getByText('M = 194.0807')).toBeInTheDocument()
  expect(screen.getByText('[M+H]⁺ 195.0879, [M+Na]⁺ 217.0699')).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: 'Cl2' })).toBeInTheDocument()
  expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/ms/analyze')
  expect(bodyOf(fetchMock.mock.calls[1])).toMatchObject({
    polarity: 'positive',
    mode: 'auto',
    tolerance: 10,
    formula: null,
  })
})

it('sends a formula and the settings, and shows the adducts with their pattern', async () => {
  const formula = {
    formula: 'C8H10N4O2',
    monoisotopic_mass: 194.080376,
    average_mass: 194.19,
    adducts: [
      adduct('[M+H]+', true, 195.08765),
      adduct('[M+NH4]+', false, 212.1142),
      adduct('[M+Na]+', true, 217.0696),
    ],
    best: 0,
  }
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(reply(makeDataset()))
    .mockResolvedValueOnce(reply(makeResult()))
    .mockResolvedValueOnce(reply(makeResult({ formula })))
  vi.stubGlobal('fetch', fetchMock)
  render(<MsWorkspace />)
  chooseFile()
  await screen.findByText('Base peak: m/z 195.0879')

  fireEvent.change(screen.getByLabelText('Formula'), { target: { value: 'C8H10N4O2' } })
  fireEvent.change(screen.getByLabelText('Tolerance'), { target: { value: '5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Negative' }))
  fireEvent.click(screen.getByRole('button', { name: 'Centroids' }))
  fireEvent.click(screen.getByRole('button', { name: 'Da' }))
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText('Formula:')).toBeInTheDocument()
  expect(screen.getByText('Monoisotopic mass 194.0804, average mass 194.19')).toBeInTheDocument()
  expect(screen.getByText('best')).toBeInTheDocument()
  expect(screen.getByText('Isotope pattern of [M+H]⁺')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Show [M+H]⁺' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(screen.queryByRole('button', { name: 'Show [M+NH₄]⁺' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show [M+Na]⁺' }))
  expect(screen.getByText('Isotope pattern of [M+Na]⁺')).toBeInTheDocument()
  const table = screen.getByText('Isotope pattern of [M+Na]⁺').closest('table')
  expect(within(table!).getByRole('cell', { name: '+1.5' })).toBeInTheDocument()
  expect(bodyOf(fetchMock.mock.calls[2])).toMatchObject({
    formula: 'C8H10N4O2',
    tolerance: 5,
    tolerance_unit: 'da',
    polarity: 'negative',
    mode: 'centroid',
  })
})

it('says when no adduct of the formula is there, and when data has unit resolution', async () => {
  const formula = {
    formula: 'C6H4Cl2',
    monoisotopic_mass: 145.969,
    average_mass: 147.0,
    adducts: [adduct('[M]+.', false, 145.9685)],
    best: null,
  }
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(reply(makeDataset()))
      .mockResolvedValueOnce(
        reply(makeResult({ formula, tolerance: 0.4, tolerance_unit: 'da', clusters: [] })),
      ),
  )
  render(<MsWorkspace />)
  chooseFile()

  expect(await screen.findByText(/None of its adducts is in the spectrum/)).toBeInTheDocument()
  expect(screen.getByText(/isotope peaks cannot be told from 1 Da steps/)).toBeInTheDocument()
  expect(screen.getByText('No isotope clusters.')).toBeInTheDocument()
})

it('says when a field is not valid', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<MsWorkspace />)
  chooseFile()
  await screen.findByText('Base peak: m/z 195.0879')

  fireEvent.change(screen.getByLabelText('Highest charge'), { target: { value: '' } })
  fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

  expect(await screen.findByText(/One of the fields is not valid/)).toBeInTheDocument()
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValueOnce(reply(makeDataset())).mockResolvedValueOnce(reply(makeResult())),
  )
  render(<MsWorkspace />)
  chooseFile('فایل داده')

  expect(await screen.findByText('جرم‌های خنثی')).toBeInTheDocument()
  expect(screen.getByText('خوشه‌های ایزوتوپی')).toBeInTheDocument()
})
