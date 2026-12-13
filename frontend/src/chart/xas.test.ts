import { expect, it } from 'vitest'

import type { XasResult } from '../api'
import { buildXasOption, xasViewToCsv, type XasLabels } from './xas'

const LABELS: XasLabels = {
  mu: 'mu',
  preEdge: 'Pre-edge line',
  postEdge: 'Post-edge curve',
  background: 'Background',
  flattened: 'Flattened',
  normalized: 'Normalized',
  e0: 'E0',
  whiteLine: 'E0 and white line',
  chi: (weight) => `chi k${weight}`,
  window: 'Window',
  magnitude: '|chi(R)|',
  real: 'Re',
  peaks: 'Peaks',
  energy: 'Energy (eV)',
  absorption: 'mu',
  normalizedAxis: 'Normalized',
  k: 'k',
  chiAxis: (weight) => `chi k${weight} axis`,
  r: 'R',
  chirAxis: (weight) => `chi R ${weight}`,
}

function result(extra: Partial<XasResult> = {}): XasResult {
  return {
    energy: [8900, 8979, 9100],
    mu: [0.3, 0.8, 1.3],
    derivative: [0, 1, 0],
    pre_edge: [0.3, 0.3, 0.3],
    post_edge: [1.3, 1.3, 1.3],
    normalized: [0, 0.5, 1],
    flattened: [0, 0.5, 1],
    e0: 8979,
    e0_found: true,
    edge_step: 1,
    white_line_energy: 8990,
    white_line_height: 1.3,
    edges: [],
    pre1: -150,
    pre2: -30,
    norm1: 100,
    norm2: 700,
    normalization_order: 2,
    exafs: true,
    background: [
      [8979, 0.8],
      [9100, 1.3],
    ],
    k: [0, 0.05],
    chi: [0, 0.1],
    chi_weighted: [0, 0.00025],
    window: [0, 1],
    r: [0, 2.2],
    chir_magnitude: [0.1, 4],
    chir_real: [0.1, -3],
    chir_imaginary: [0, 2],
    peaks: [{ r: 2.2, magnitude: 4 }],
    rbkg: 1,
    kweight: 2,
    kmin: 2,
    kmax: 14,
    dk: 1,
    ...extra,
  }
}

it('draws each view with its own series and axes', () => {
  const outcome = { result: result(), raw: [] }

  const names = (view: 'mu' | 'normalized' | 'k' | 'r') =>
    buildXasOption(outcome, view, LABELS).series.map((item) => item.name)

  expect(names('mu')).toEqual(['mu', 'Pre-edge line', 'Post-edge curve', 'Background', 'E0'])
  expect(names('normalized')).toEqual(['Flattened', 'Normalized', 'E0 and white line'])
  expect(names('k')).toEqual(['chi k2', 'Window'])
  expect(names('r')).toEqual(['|chi(R)|', 'Re', 'Peaks'])
  expect(buildXasOption(outcome, 'r', LABELS).yAxis).toMatchObject({ name: 'chi R 2' })
  expect(buildXasOption(outcome, 'normalized', LABELS).series[2]?.data).toEqual([
    { name: 'E0 8979.0', value: [8979, 0.5] },
    { name: '8990.0', value: [8990, 1.3] },
  ])
})

it('leaves out the background without EXAFS', () => {
  const series = buildXasOption(
    { result: result({ background: [], exafs: false }), raw: [] },
    'mu',
    LABELS,
  ).series

  expect(series.map((item) => item.name)).not.toContain('Background')
})

it('writes each view as CSV', () => {
  const data = result()

  expect(xasViewToCsv(data, 'normalized').split('\n')[1]).toBe('8900,0.3,0.3,1.3,0,0')
  expect(xasViewToCsv(data, 'k').split('\n')).toEqual([
    'k_inverse_angstrom,chi,chi_k2,window',
    '0,0,0,0',
    '0.05,0.1,0.00025,1',
  ])
  expect(xasViewToCsv(data, 'r').split('\n')[2]).toBe('2.2,4,-3,2')
})
