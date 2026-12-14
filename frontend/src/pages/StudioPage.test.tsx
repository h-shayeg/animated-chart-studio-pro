import { screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAccessStore } from '../access/store'
import type { Dataset, XrdIdentifyResult, XrdResult } from '../api'
import { useAuthStore } from '../auth/store'
import { defaultConfig } from '../chart/types'
import { INITIAL_VALUES } from '../chart/xrdOptions'
import type { SavedAnalysisDetail } from '../projects/api'
import { useDatasetStore } from '../store'
import { USER, jsonResponse, renderPage, sentBody, sentForm, stubApi } from '../test-utils'
import { StudioPage } from './StudioPage'

// The charts are covered by their own tests; here they would only slow things down.
vi.mock('../components/XrdChart', () => ({ XrdChart: () => null }))
vi.mock('../components/ChartView', () => ({ ChartView: () => null }))

const pattern: Dataset = {
  filename: 'si.csv',
  rows: 40,
  columns: [
    { name: 'two_theta', kind: 'numeric', missing: 0 },
    { name: 'intensity', kind: 'numeric', missing: 0 },
  ],
  data: Array.from({ length: 40 }, (_, index) => ({
    two_theta: 20 + index * 0.5,
    intensity: 100 + index,
  })),
}

const result: XrdResult = {
  two_theta: [20, 28.44, 40],
  smoothed: [100, 1100, 100],
  baseline: [100, 100, 100],
  corrected: [0, 1000, 0],
  peaks: [
    {
      position: 28.44,
      d_spacing: 3.1357,
      height: 1000,
      relative_intensity: 100,
      fwhm: 0.207,
      crystallite_size: 39.7,
    },
  ],
}

const identification: XrdIdentifyResult = {
  phases: [
    {
      name: 'Silicon',
      formula: 'Si',
      space_group: 'Fd-3m',
      score: 0.97,
      matches: [{ peak_index: 0, hkl: [[1, 1, 1]], reference_two_theta: 28.44, difference: 0 }],
      missing: 0,
    },
  ],
  assignments: [{ peak_index: 0, phase_index: 0, hkl: [[1, 1, 1]] }],
}

const XRD_ANALYSIS: SavedAnalysisDetail = {
  id: 'a1',
  project_id: 'p1',
  project_name: 'Ni foam',
  dataset_id: 'd1',
  dataset_filename: 'si.csv',
  tool: 'xrd',
  name: 'Silicon peaks',
  size_bytes: 1200,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T09:00:00Z',
  settings: {
    version: 1,
    header: true,
    columns: { angle: 'two_theta', intensity: 'intensity' },
    baseline: 'none',
    values: { ...INITIAL_VALUES, tolerance: '0.25' },
  },
  result: { outcome: { result, raw: [100, 1100, 100] }, identification },
}

beforeEach(() => {
  useDatasetStore.getState().reset()
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  useAccessStore.setState({
    access: {
      plan: null,
      ends_at: null,
      features: [
        'chart',
        'xrd',
        'raman',
        'ftir',
        'uvvis',
        'pl',
        'xps',
        'eds',
        'xas',
        'nmr',
        'ms',
        'thermal',
        'tpdr',
      ],
    },
    status: 'ready',
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function selected(name: string) {
  return screen.getByRole('tab', { name, selected: true })
}

it('opens a saved XRD analysis with its settings and result, without analysing again', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a1': () => jsonResponse(XRD_ANALYSIS),
    'GET /api/v1/datasets/d1/file': () => new Response('two_theta,intensity\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(pattern),
  })
  renderPage(<StudioPage />, '/?open=a1', '/')

  expect(await screen.findByText('Silicon (Si)')).toBeInTheDocument()
  expect(selected('XRD')).toBeInTheDocument()
  expect(screen.getByText('28.44')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Keep' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('Matching tolerance (°)')).toHaveValue(0.25)
  expect(screen.getByRole('link', { name: 'Saved in Ni foam' })).toHaveAttribute(
    'href',
    '/projects/p1',
  )
  expect((sentForm(fetchMock, '/api/v1/datasets/parse').get('file') as File).name).toBe('si.csv')
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/xrd/analyze')).toBe(false)
})

it('shows the saved result of an analysis whose file was deleted', async () => {
  stubApi({
    'GET /api/v1/analyses/a1': () =>
      jsonResponse({ ...XRD_ANALYSIS, dataset_id: null, dataset_filename: null }),
  })
  renderPage(<StudioPage />, '/?open=a1', '/')

  expect(await screen.findByText(/The file of this analysis has been deleted/)).toBeInTheDocument()
  expect(screen.getByText('Silicon (Si)')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Analyze' })).toBeDisabled()
})

it('opens a saved file in Raman and analyses it as a new upload', async () => {
  const spectrum: Dataset = {
    filename: 'graphene.txt',
    rows: 40,
    columns: [
      { name: 'Column 1', kind: 'numeric', missing: 0 },
      { name: 'Column 2', kind: 'numeric', missing: 0 },
    ],
    data: Array.from({ length: 40 }, (_, index) => ({
      'Column 1': 1000 + index * 5,
      'Column 2': 500 + (index % 11) * 30,
    })),
  }
  const fetchMock = stubApi({
    'GET /api/v1/datasets/d2': () =>
      jsonResponse({
        id: 'd2',
        project_id: 'p1',
        project_name: 'Ni foam',
        filename: 'graphene.txt',
        size_bytes: 10,
        row_count: 40,
        has_header: false,
        columns: [],
        created_at: '2026-12-06T08:00:00Z',
      }),
    'GET /api/v1/datasets/d2/file': () => new Response('1000 10\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
    'POST /api/v1/raman/analyze': () =>
      jsonResponse({
        shift: [1000, 1350, 1580],
        despiked: [10, 10, 10],
        spikes: 0,
        smoothed: [10, 10, 10],
        baseline: [0, 0, 0],
        corrected: [10, 10, 10],
        fit: null,
        peaks: [],
        carbon: null,
      }),
  })
  renderPage(<StudioPage />, '/?file=d2&tool=raman', '/')

  await waitFor(() =>
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/raman/analyze')).toBe(true),
  )
  expect(selected('Raman')).toBeInTheDocument()
  expect(sentForm(fetchMock, '/api/v1/datasets/parse').get('header')).toBe('false')
  const sent = sentBody(fetchMock, 'POST /api/v1/raman/analyze') as { shift: number[] }
  expect(sent.shift.slice(0, 2)).toEqual([1000, 1005])
})

it('opens a saved FTIR analysis in its own unit, without analysing again', async () => {
  const ftir: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a4',
    dataset_filename: 'ester.csv',
    tool: 'ftir',
    name: 'Ester',
    settings: {
      version: 1,
      header: true,
      columns: { wavenumber: 'wavenumber', intensity: 'absorbance' },
      choices: { yKind: 'absorbance', baseline: 'none' },
      values: {},
    },
    result: {
      outcome: {
        result: {
          y_kind: 'absorbance',
          wavenumber: [1000, 1742, 3000],
          absorbance: [0, 1, 0],
          smoothed: [0, 1, 0],
          baseline: [0, 0, 0],
          corrected: [0, 1, 0],
          clipped: 0,
          peaks: [
            {
              position: 1742,
              height: 1,
              relative_intensity: 100,
              fwhm: 25,
              transmittance: null,
              groups: ['co-ester'],
            },
          ],
          groups: [
            {
              id: 'co-ester',
              bond: 'C=O',
              name_en: 'Ester carbonyl',
              name_fa: 'کربونیل استر',
              low: 1735,
              high: 1750,
              strength: 'strong',
              shape: 'sharp',
              kind: 'organic',
            },
          ],
        },
        raw: [0, 1, 0],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'ester.csv',
    rows: 2,
    columns: [
      { name: 'wavenumber', kind: 'numeric', missing: 0 },
      { name: 'absorbance', kind: 'numeric', missing: 0 },
    ],
    data: [
      { wavenumber: 1000, absorbance: 0 },
      { wavenumber: 3000, absorbance: 0 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a4': () => jsonResponse(ftir),
    'GET /api/v1/datasets/d1/file': () => new Response('wavenumber,absorbance\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a4', '/')

  expect((await screen.findAllByText('Ester carbonyl')).length).toBeGreaterThan(0)
  expect(selected('FTIR')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Absorbance' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Keep' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/ftir/analyze')).toBe(false)
})

it('opens a saved UV-Vis analysis with its band gap, without analysing again', async () => {
  const uvvis: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a5',
    dataset_filename: 'powder.csv',
    tool: 'uvvis',
    name: 'Powder',
    settings: {
      version: 1,
      header: true,
      columns: { wavelength: 'wavelength', intensity: 'reflectance' },
      choices: { yKind: 'reflectance_percent', transition: 'indirect' },
      values: {},
    },
    result: {
      outcome: {
        result: {
          y_kind: 'reflectance_percent',
          quantity: 'kubelka_munk',
          wavelength: [300, 400, 500],
          values: [3, 0.5, 0.01],
          smoothed: [3, 0.5, 0.01],
          clipped: 0,
          peaks: [],
          tauc: {
            transition: 'indirect',
            exponent: 0.5,
            energy: [2.48, 3.1, 4.13],
            values: [0.05, 0.4, 1],
            fit: {
              low: 3.2,
              high: 3.4,
              points: 12,
              slope: 2,
              intercept: -6.2,
              r_squared: 0.998,
              band_gap: 3.1,
              edge_wavelength: 400,
              automatic: true,
            },
            baseline: null,
          },
          beer_lambert: null,
        },
        raw: [10, 40, 90],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'powder.csv',
    rows: 2,
    columns: [
      { name: 'wavelength', kind: 'numeric', missing: 0 },
      { name: 'reflectance', kind: 'numeric', missing: 0 },
    ],
    data: [
      { wavelength: 300, reflectance: 10 },
      { wavelength: 500, reflectance: 90 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a5': () => jsonResponse(uvvis),
    'GET /api/v1/datasets/d1/file': () => new Response('wavelength,reflectance\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a5', '/')

  expect(await screen.findByText(/= 3.10 eV/)).toBeInTheDocument()
  expect(selected('UV-Vis')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'R (%)' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Indirect' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/uvvis/analyze')).toBe(false)
})

it('opens a saved PL analysis with its bands, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a6',
    dataset_filename: 'zno.csv',
    tool: 'pl',
    name: 'ZnO',
    settings: {
      version: 1,
      header: true,
      columns: { wavelength: 'wavelength', intensity: 'counts' },
      choices: { despike: true, baseline: 'offset', shape: 'gaussian', axis: 'wavelength' },
      values: {},
    },
    result: {
      outcome: {
        result: {
          wavelength: [370, 380, 390],
          despiked: [10, 100, 10],
          spikes: 0,
          smoothed: [10, 100, 10],
          baseline: [0, 0, 0],
          corrected: [10, 100, 10],
          energy: [3.18, 3.26, 3.35],
          energy_intensity: [10, 100, 10],
          fit_axis: 'wavelength',
          band_shape: 'gaussian',
          fit: [10, 100, 10],
          components: [[10, 100, 10]],
          fit_energy: [10, 100, 10],
          components_energy: [[10, 100, 10]],
          r_squared: 0.999,
          bands: [
            {
              position: 380,
              energy: 3.263,
              height: 100,
              relative_intensity: 100,
              fwhm: 14,
              fwhm_energy: 0.12,
              area: 1,
              area_percent: 100,
              fitted: true,
              artifact: null,
            },
          ],
          integrated: 1500,
          excluded: [],
        },
        raw: [10, 100, 10],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'zno.csv',
    rows: 2,
    columns: [
      { name: 'wavelength', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: [
      { wavelength: 370, counts: 10 },
      { wavelength: 390, counts: 10 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a6': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('wavelength,counts\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a6', '/')

  expect(await screen.findByText('380.0 nm · 3.263 eV')).toBeInTheDocument()
  expect(selected('PL')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Wavelength (nm)' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // Raman's tab, hidden, has the same box, unchecked.
  const boxes = screen.getAllByLabelText('Remove cosmic-ray spikes') as HTMLInputElement[]
  expect(boxes.filter((box) => box.checked)).toHaveLength(1)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/pl/analyze')).toBe(false)
})

it('opens a saved XPS region with its components, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a7',
    dataset_filename: 'c1s.csv',
    tool: 'xps',
    name: 'C 1s',
    settings: {
      version: 1,
      header: true,
      columns: { energy: 'be', intensity: 'counts' },
      choices: {
        mode: 'region',
        source: 'al',
        axis: 'binding',
        charge: 'auto',
        background: 'shirley',
      },
      values: {},
    },
    result: {
      outcome: {
        result: {
          mode: 'region',
          source: 'al',
          photon_energy: 1486.6,
          energy: [283, 284.8, 287],
          intensity: [10, 100, 10],
          smoothed: [10, 100, 10],
          background: [5, 6, 7],
          charge_reference: 'auto',
          c1s_position: 287.1,
          shift: -2.3,
          peaks: [],
          elements: [],
          ke_exponent: 0.6,
          fit: [10, 100, 10],
          components: [[10, 100, 10]],
          bands: [
            {
              center: 284.8,
              height: 95,
              fwhm: 1.1,
              area: 120,
              area_percent: 100,
              states: [
                {
                  element: 'C',
                  line: '1s',
                  label: 'C\u2013C, C\u2013H',
                  kind: 'group',
                  be: 284.8,
                  low: 284.8,
                  high: 284.8,
                  delta: 0,
                },
              ],
            },
          ],
          r_squared: 0.998,
          lorentzian_percent: 30,
          region: 'C 1s',
        },
        raw: [10, 100, 10],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'c1s.csv',
    rows: 2,
    columns: [
      { name: 'be', kind: 'numeric', missing: 0 },
      { name: 'counts', kind: 'numeric', missing: 0 },
    ],
    data: [
      { be: 283, counts: 10 },
      { be: 287, counts: 10 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a7': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('be,counts\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a7', '/')

  expect(await screen.findByText('C 1s region · Components')).toBeInTheDocument()
  expect(selected('XPS')).toBeInTheDocument()
  expect(screen.getByText('C\u2013C, C\u2013H (C 1s, 284.8 eV)')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Region' })).toHaveAttribute('aria-pressed', 'true')
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/xps/analyze')).toBe(false)
})

it('opens a saved EDS analysis with its composition, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a8',
    dataset_filename: 'catalyst.msa',
    tool: 'eds',
    name: 'Catalyst',
    settings: {
      version: 1,
      header: true,
      columns: { energy: 'Energy (keV)', intensity: 'Counts' },
      choices: { unit: 'kev', calibration: 'auto' },
      values: { beam: '20' },
    },
    result: {
      outcome: {
        result: {
          energy: [0.5, 8, 8.1],
          counts: [10, 100, 10],
          smoothed: [10, 100, 10],
          background: [5, 6, 7],
          fit: [10, 100, 10],
          r_squared: 0.9999,
          peaks: [],
          elements: [
            {
              symbol: 'Cu',
              family: 'K',
              line: 'K\u03b11',
              energy: 8.0478,
              counts: 500000,
              error: 900,
              overvoltage: 2.23,
              absorption: 0.98,
              weight_percent: 41.8,
              atomic_percent: 21.9,
              atomic_error: 0.04,
              detected: true,
              found: true,
              curve: [5, 100, 7],
            },
          ],
          beam_energy: 20,
          resolution: 130.2,
          takeoff_angle: 35,
          energy_offset: 0,
          energy_gain: 1,
          calibrated: true,
        },
        raw: [10, 100, 10],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'catalyst.msa',
    rows: 2,
    columns: [
      { name: 'Energy (keV)', kind: 'numeric', missing: 0 },
      { name: 'Counts', kind: 'numeric', missing: 0 },
    ],
    data: [
      { 'Energy (keV)': 0.5, Counts: 10 },
      { 'Energy (keV)': 8.1, Counts: 10 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a8': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a8', '/')

  expect(await screen.findByText('Composition')).toBeInTheDocument()
  expect(selected('EDS')).toBeInTheDocument()
  expect(screen.getByText('41.8')).toBeInTheDocument()
  expect(screen.getByLabelText('Beam energy (kV)')).toHaveValue(20)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/eds/analyze')).toBe(false)
})

it('opens a saved XAS analysis with its edge, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a9',
    dataset_filename: 'cu-foil.csv',
    tool: 'xas',
    name: 'Cu foil',
    settings: {
      version: 1,
      header: true,
      columns: { energy: 'energy', intensity: 'mu' },
      choices: { unit: 'ev', kweight: '3', order: 'auto' },
      values: { kmin: '3' },
    },
    result: {
      outcome: {
        result: {
          energy: [8900, 8979, 9100],
          mu: [0.3, 0.8, 1.3],
          derivative: [0, 1, 0],
          pre_edge: [0.3, 0.3, 0.3],
          post_edge: [1.3, 1.3, 1.3],
          normalized: [0, 0.5, 1],
          flattened: [0, 0.5, 1],
          e0: 8978.9,
          e0_found: true,
          edge_step: 0.98,
          white_line_energy: 8989.3,
          white_line_height: 1.4,
          edges: [{ element: 'Cu', edge: 'K', energy: 8978.9, shift: 0 }],
          pre1: -150,
          pre2: -30,
          norm1: 100,
          norm2: 742,
          normalization_order: 2,
          exafs: false,
          background: [],
          k: [],
          chi: [],
          chi_weighted: [],
          window: [],
          r: [],
          chir_magnitude: [],
          chir_real: [],
          chir_imaginary: [],
          peaks: [],
          rbkg: 1,
          kweight: 3,
          kmin: 3,
          kmax: 0,
          dk: 1,
        },
        raw: [0.3, 0.8, 1.3],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'cu-foil.csv',
    rows: 2,
    columns: [
      { name: 'energy', kind: 'numeric', missing: 0 },
      { name: 'mu', kind: 'numeric', missing: 0 },
    ],
    data: [
      { energy: 8900, mu: 0.3 },
      { energy: 9100, mu: 1.3 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a9': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a9', '/')

  expect(await screen.findByText(/Cu K edge/)).toBeInTheDocument()
  expect(selected('XAS')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'k³' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('k from (Å⁻¹)')).toHaveValue(3)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/xas/analyze')).toBe(false)
})

it('opens a saved NMR analysis with its data line, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a10',
    dataset_filename: 'cinnamate.jdx',
    tool: 'nmr',
    name: 'Cinnamate',
    settings: {
      version: 1,
      header: true,
      columns: { shift: 'ppm', intensity: 'Intensity' },
      choices: {
        nucleus: '1h',
        unit: 'ppm',
        solvent: 'cdcl3',
        reference: 'solvent',
        baseline: 'auto',
      },
      values: { frequency: '400.13' },
    },
    result: {
      outcome: {
        result: {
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
          noise: 0.6,
          lines: [],
          signals: [],
          integral_reference: null,
          reference_count: 1,
          auto_count: null,
          standard_concentration: null,
          max_coupling: 20,
          min_integral: 1,
          data_line: '¹H NMR (400 MHz, CDCl3) δ 3.83 (s, 3H).',
        },
        raw: [0, 1, 0],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'cinnamate.jdx',
    rows: 2,
    columns: [
      { name: 'ppm', kind: 'numeric', missing: 0 },
      { name: 'Intensity', kind: 'numeric', missing: 0 },
    ],
    data: [
      { ppm: 10, Intensity: 0 },
      { ppm: 0, Intensity: 1 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a10': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a10', '/')

  expect(await screen.findByText('¹H NMR (400 MHz, CDCl3) δ 3.83 (s, 3H).')).toBeInTheDocument()
  expect(selected('NMR')).toBeInTheDocument()
  expect(screen.getByLabelText('Frequency (MHz)')).toHaveValue(400.13)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/nmr/analyze')).toBe(false)
})

it('opens a saved MS analysis with its peaks, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a11',
    dataset_filename: 'run.mzML',
    tool: 'ms',
    name: 'Caffeine',
    settings: {
      version: 1,
      header: true,
      columns: { mz: 'mz', intensity: 'Intensity' },
      choices: { polarity: 'positive', mode: 'auto', unit: 'ppm' },
      values: { formula: 'C8H10N4O2' },
    },
    result: {
      outcome: {
        result: {
          mz: [195.0, 195.0879],
          intensity: [0, 1000],
          mode: 'profile',
          polarity: 'positive',
          floor: 5,
          base_mz: 195.0879,
          base_intensity: 1000,
          peaks: [],
          found: 1,
          clusters: [],
          neutral_masses: [],
          formula: null,
          tolerance: 10,
          tolerance_unit: 'ppm',
          min_intensity: 1,
          max_charge: 3,
        },
        raw: [0, 1000],
      },
      identification: null,
    },
  }
  const spectrum: Dataset = {
    filename: 'run.mzML',
    rows: 2,
    columns: [
      { name: 'mz', kind: 'numeric', missing: 0 },
      { name: 'Intensity', kind: 'numeric', missing: 0 },
    ],
    data: [
      { mz: 195.0, Intensity: 0 },
      { mz: 195.0879, Intensity: 1000 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a11': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(spectrum),
  })
  renderPage(<StudioPage />, '/?open=a11', '/')

  expect(await screen.findByText('Base peak: m/z 195.0879')).toBeInTheDocument()
  expect(selected('Mass spec')).toBeInTheDocument()
  expect(screen.getByLabelText('Formula')).toHaveValue('C8H10N4O2')
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/ms/analyze')).toBe(false)
})

it('opens a saved TGA analysis with its steps, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a12',
    dataset_filename: 'oxalate.csv',
    tool: 'thermal',
    name: 'Calcium oxalate',
    settings: {
      version: 1,
      header: true,
      columns: { temperature: 'Temperature (°C)', intensity: 'Weight (mg)' },
      choices: { mode: 'tga', temperatureUnit: 'c', massUnit: 'mg', flowUnit: 'w_g', endo: 'down' },
      values: { molarMass: '146.11' },
    },
    result: {
      outcome: {
        result: {
          temperature: [100, 200],
          mode: 'tga',
          temperature_unit: 'c',
          tga: {
            mass: [100, 87.7],
            dtg: [0, 0],
            initial_mass_mg: 10,
            residue: 87.7,
            residue_mg: 8.77,
            residue_molar: 128.1,
            t5: 170.4,
            t10: 192.3,
            t50: null,
            steps: [
              {
                start: 120,
                end: 230,
                onset: 151,
                endset: 199,
                peak: 175,
                rate: 0.5,
                loss: 12.33,
                loss_mg: 1.233,
                molar_loss: 18.02,
                species: ['H2O'],
              },
            ],
            smoothing: 5,
            min_step: 0.5,
            molar_mass: 146.11,
          },
          dsc: null,
        },
        raw: [10, 8.77],
      },
      identification: null,
    },
  }
  const ramp: Dataset = {
    filename: 'oxalate.csv',
    rows: 2,
    columns: [
      { name: 'Temperature (°C)', kind: 'numeric', missing: 0 },
      { name: 'Weight (mg)', kind: 'numeric', missing: 0 },
    ],
    data: [
      { 'Temperature (°C)': 100, 'Weight (mg)': 10 },
      { 'Temperature (°C)': 200, 'Weight (mg)': 8.77 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a12': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(ramp),
  })
  renderPage(<StudioPage />, '/?open=a12', '/')

  expect(await screen.findByText('H2O')).toBeInTheDocument()
  expect(selected('TGA / DSC')).toBeInTheDocument()
  expect(screen.getByLabelText('Molar mass (g/mol)')).toHaveValue(146.11)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/thermal/analyze')).toBe(false)
})

it('opens a saved TPR analysis with its components, without analysing again', async () => {
  const saved: SavedAnalysisDetail = {
    ...XRD_ANALYSIS,
    id: 'a13',
    dataset_filename: 'h2-tpr.csv',
    tool: 'tpdr',
    name: 'Copper catalyst',
    settings: {
      version: 1,
      header: true,
      columns: { temperature: 'Temperature (°C)', intensity: 'TCD Signal (mV)' },
      choices: {
        mode: 'tpr',
        temperatureUnit: 'c',
        baseline: 'linear',
        shape: 'gaussian',
        invert: 'no',
        shoulders: 'yes',
      },
      values: { calibration: '1', sampleMass: '50' },
    },
    result: {
      outcome: {
        result: {
          temperature: [100, 300],
          signal: [2, 2.5],
          baseline: [2, 2],
          mode: 'tpr',
          temperature_unit: 'c',
          range_start: 100,
          range_end: 300,
          range_temperature: [100, 300],
          corrected: [0, 0.5],
          peaks: [
            {
              position: 254.97,
              fwhm: 40,
              height: 0.59,
              area: 25,
              area_time: 150,
              share: 100,
              amount: 150,
              amount_per_gram: 3000,
              activation_energy: null,
            },
          ],
          components: [[0, 0.5]],
          fit: [0, 0.5],
          r_squared: 0.999,
          total_area: 25,
          total_area_time: 150,
          total_amount: 150,
          total_per_gram: 3000,
          shape: 'gaussian',
          heating_rate: 10,
          calibration: 1,
          sample_mass: 50,
          prefactor: 1e13,
        },
        raw: [2, 2.5],
      },
      identification: null,
    },
  }
  const ramp: Dataset = {
    filename: 'h2-tpr.csv',
    rows: 2,
    columns: [
      { name: 'Temperature (°C)', kind: 'numeric', missing: 0 },
      { name: 'TCD Signal (mV)', kind: 'numeric', missing: 0 },
    ],
    data: [
      { 'Temperature (°C)': 100, 'TCD Signal (mV)': 2 },
      { 'Temperature (°C)': 300, 'TCD Signal (mV)': 2.5 },
    ],
  }
  const fetchMock = stubApi({
    'GET /api/v1/analyses/a13': () => jsonResponse(saved),
    'GET /api/v1/datasets/d1/file': () => new Response('x'),
    'POST /api/v1/datasets/parse': () => jsonResponse(ramp),
  })
  renderPage(<StudioPage />, '/?open=a13', '/')

  expect(await screen.findByText('255.0')).toBeInTheDocument()
  expect(selected('TPD / TPR')).toBeInTheDocument()
  expect(screen.getByLabelText('Calibration (µmol per signal·s)')).toHaveValue(1)
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/tpdr/analyze')).toBe(false)
})

it('opens a saved chart with its own settings', async () => {
  const sales: Dataset = {
    filename: 'sales.csv',
    rows: 2,
    columns: [
      { name: 'month', kind: 'datetime', missing: 0 },
      { name: 'sales', kind: 'numeric', missing: 0 },
    ],
    data: [
      { month: '2025-01-01', sales: 120 },
      { month: '2025-02-01', sales: 135 },
    ],
  }
  stubApi({
    'GET /api/v1/analyses/a3': () =>
      jsonResponse({
        ...XRD_ANALYSIS,
        id: 'a3',
        tool: 'chart',
        dataset_filename: 'sales.csv',
        settings: {
          version: 1,
          header: true,
          config: { ...defaultConfig(sales), type: 'bar', title: 'Kept title' },
        },
        result: null,
      }),
    'GET /api/v1/datasets/d1/file': () => new Response('month,sales\n'),
    'POST /api/v1/datasets/parse': () => jsonResponse(sales),
  })
  renderPage(<StudioPage />, '/?open=a3', '/')

  expect(await screen.findByDisplayValue('Kept title')).toBeInTheDocument()
  expect(selected('Charts')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Bar' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('link', { name: 'Saved in Ni foam' })).toBeInTheDocument()
})

it('says so when the file of a saved chart was deleted', async () => {
  stubApi({
    'GET /api/v1/analyses/a3': () =>
      jsonResponse({
        ...XRD_ANALYSIS,
        tool: 'chart',
        dataset_id: null,
        dataset_filename: null,
        settings: { config: {} },
        result: null,
      }),
  })
  renderPage(<StudioPage />, '/?open=a3', '/')

  expect(await screen.findByText(/The file of this chart has been deleted/)).toBeInTheDocument()
})

it('says so when saved work cannot be opened', async () => {
  stubApi({
    'GET /api/v1/analyses/gone': () =>
      jsonResponse({ detail: { code: 'not_found', message: 'No.' } }, 404),
  })
  renderPage(<StudioPage />, '/?open=gone', '/')

  expect(await screen.findByText('The saved work could not be opened.')).toBeInTheDocument()
})

it('ignores a file to open in a tool it does not know', () => {
  stubApi({})
  renderPage(<StudioPage />, '/?file=d1&tool=gc', '/')

  expect(screen.queryByText('Opening your saved work…')).not.toBeInTheDocument()
  expect(selected('Charts')).toBeInTheDocument()
})
