import { describe, expect, it } from 'vitest'

import type { Dataset } from '../api'
import { FTIR_INITIAL_CHOICES, FTIR_INITIAL_VALUES } from '../chart/ftirOptions'
import { UVVIS_INITIAL_CHOICES, UVVIS_INITIAL_VALUES } from '../chart/uvvisOptions'
import { PL_INITIAL_CHOICES, PL_INITIAL_VALUES } from '../chart/plOptions'
import { XPS_INITIAL_CHOICES, XPS_INITIAL_VALUES } from '../chart/xpsOptions'
import { EDS_INITIAL_CHOICES, EDS_INITIAL_VALUES } from '../chart/edsOptions'
import { XAS_INITIAL_CHOICES, XAS_INITIAL_VALUES } from '../chart/xasOptions'
import { NMR_INITIAL_CHOICES, NMR_INITIAL_VALUES } from '../chart/nmrOptions'
import { MS_INITIAL_CHOICES, MS_INITIAL_VALUES } from '../chart/msOptions'
import { THERMAL_INITIAL_CHOICES, THERMAL_INITIAL_VALUES } from '../chart/thermalOptions'
import { TPDR_INITIAL_CHOICES, TPDR_INITIAL_VALUES } from '../chart/tpdrOptions'
import { RAMAN_INITIAL_CHOICES, RAMAN_INITIAL_VALUES } from '../chart/ramanOptions'
import { defaultConfig } from '../chart/types'
import { INITIAL_VALUES } from '../chart/xrdOptions'
import {
  SETTINGS_VERSION,
  chartSettings,
  ftirSettings,
  uvvisSettings,
  plSettings,
  ramanSettings,
  restoreChartConfig,
  restoreColumns,
  restoreFtirResult,
  restoreFtirSettings,
  restoreUvVisResult,
  restoreUvVisSettings,
  restorePlResult,
  restorePlSettings,
  restoreXpsResult,
  restoreXpsSettings,
  restoreEdsResult,
  restoreEdsSettings,
  edsSettings,
  restoreXasResult,
  restoreXasSettings,
  xasSettings,
  nmrSettings,
  restoreNmrResult,
  restoreNmrSettings,
  msSettings,
  restoreMsResult,
  restoreMsSettings,
  restoreRamanResult,
  restoreRamanSettings,
  restoreValues,
  restoreXrdResult,
  restoreXrdSettings,
  xpsSettings,
  xrdSettings,
  restoreThermalResult,
  restoreThermalSettings,
  thermalSettings,
  restoreTpdrResult,
  restoreTpdrSettings,
  tpdrSettings,
} from './restore'

const dataset: Dataset = {
  filename: 'si.csv',
  rows: 2,
  columns: [
    { name: 'month', kind: 'text', missing: 0 },
    { name: 'two_theta', kind: 'numeric', missing: 0 },
    { name: 'intensity', kind: 'numeric', missing: 0 },
  ],
  data: [
    { month: 'a', two_theta: 20, intensity: 5 },
    { month: 'b', two_theta: 21, intensity: 6 },
  ],
}

describe('typed values and choices', () => {
  it('keeps saved text for known fields and defaults for the rest', () => {
    const values = restoreValues({ tolerance: '0.2', smoothing: 7, unknown: 'x' }, INITIAL_VALUES)

    expect(values).toEqual({ ...INITIAL_VALUES, tolerance: '0.2' })
  })

  it('uses the defaults for something that is not an object', () => {
    expect(restoreValues('nonsense', INITIAL_VALUES)).toEqual(INITIAL_VALUES)
  })

  it('keeps columns only when each is a number column of the file', () => {
    const keys = ['angle', 'intensity'] as const
    const good = { angle: 'two_theta', intensity: 'intensity' }

    expect(restoreColumns(good, dataset, keys)).toEqual(good)
    expect(restoreColumns({ angle: 'month', intensity: 'intensity' }, dataset, keys)).toBeNull()
    expect(restoreColumns({ angle: 'two_theta' }, dataset, keys)).toBeNull()
    expect(restoreColumns(null, dataset, keys)).toBeNull()
  })
})

describe('charts', () => {
  it('restores a saved chart on top of the default one', () => {
    const saved = {
      ...defaultConfig(dataset),
      type: 'bar' as const,
      title: 'Batch 3',
      durationMs: 4000,
    }

    const config = restoreChartConfig(chartSettings(saved, true).config, dataset)

    expect(config).toMatchObject({ type: 'bar', title: 'Batch 3', durationMs: 4000 })
    expect(chartSettings(saved, false)).toMatchObject({ version: SETTINGS_VERSION, header: false })
  })

  it('drops fields of the wrong kind and columns the file does not have', () => {
    const config = restoreChartConfig(
      {
        title: 42,
        xColumn: 'gone',
        yColumns: ['intensity', 'gone', 'month', 7],
        restColor: '#ff0000',
        ranges: [{ id: 'r1', from: 1, to: 2, color: '#000' }, 'bad'],
        magnifier: { enabled: true },
      },
      dataset,
    )
    const base = defaultConfig(dataset)

    expect(config.title).toBe(base.title)
    expect(config.xColumn).toBe(base.xColumn)
    expect(config.yColumns).toEqual(['intensity'])
    expect(config.restColor).toBe('#ff0000')
    expect(config.ranges).toHaveLength(1)
    expect(config.magnifier).toEqual({ ...base.magnifier, enabled: true })
  })

  it('opens with the default chart when nothing usable was saved', () => {
    expect(restoreChartConfig(undefined, dataset)).toEqual(defaultConfig(dataset))
  })
})

describe('XRD', () => {
  const outcome = {
    result: { two_theta: [20, 21], smoothed: [], baseline: [], corrected: [], peaks: [] },
    raw: [5, 6],
  }

  it('saves and restores the columns, the baseline and the typed values', () => {
    const state = {
      columns: { angle: 'two_theta', intensity: 'intensity' },
      baseline: 'none' as const,
      values: { ...INITIAL_VALUES, wavelength: '1.7890' },
    }

    expect(restoreXrdSettings(xrdSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(restoreXrdSettings({ baseline: 'magic' }, dataset)).toEqual({
      columns: null,
      baseline: 'snip',
      values: INITIAL_VALUES,
    })
    expect(restoreXrdSettings(null, null).columns).toBeNull()
  })

  it('restores a saved result and its identification', () => {
    const identification = { phases: [], assignments: [] }

    expect(restoreXrdResult({ outcome, identification })).toEqual({ outcome, identification })
    expect(restoreXrdResult({ outcome, identification: 'x' })?.identification).toBeNull()
  })

  it('ignores a result that is not one', () => {
    expect(restoreXrdResult(null)).toBeNull()
    expect(restoreXrdResult({ outcome: { result: {}, raw: [1] } })).toBeNull()
    expect(restoreXrdResult({ outcome: { result: outcome.result, raw: ['a'] } })).toBeNull()
  })
})

describe('Raman', () => {
  const outcome = {
    result: { shift: [100, 101], peaks: [], carbon: null },
    raw: [5, 6],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { shift: 'two_theta', intensity: 'intensity' },
      choices: { baseline: 'snip' as const, despike: true, shape: 'none' as const },
      values: { ...RAMAN_INITIAL_VALUES, laser: '785' },
    }

    expect(restoreRamanSettings(ramanSettings(state, false), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(restoreRamanSettings({ choices: { despike: 'yes', shape: 1 } }, dataset)).toEqual({
      columns: null,
      choices: RAMAN_INITIAL_CHOICES,
      values: RAMAN_INITIAL_VALUES,
    })
  })

  it('restores a saved result and ignores one that is not', () => {
    const identification = { materials: [], assignments: [] }

    expect(restoreRamanResult({ outcome, identification })).toEqual({ outcome, identification })
    expect(restoreRamanResult({ outcome })?.identification).toBeNull()
    expect(restoreRamanResult({ outcome: { result: { shift: 'x' }, raw: [] } })).toBeNull()
  })
})

describe('FTIR', () => {
  const outcome = {
    result: { y_kind: 'absorbance', wavenumber: [1000, 1002], peaks: [], groups: [] },
    raw: [0.1, 0.2],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { wavenumber: 'two_theta', intensity: 'intensity' },
      choices: { yKind: 'absorbance' as const, baseline: 'arpls' as const },
      values: { ...FTIR_INITIAL_VALUES, tolerance: '15' },
    }

    expect(restoreFtirSettings(ftirSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreFtirSettings({ columns: { wavenumber: 'month' }, choices: { yKind: 'x' } }, dataset),
    ).toEqual({ columns: null, choices: FTIR_INITIAL_CHOICES, values: FTIR_INITIAL_VALUES })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreFtirResult({ outcome, identification: { materials: [] } })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreFtirResult(null)).toBeNull()
    expect(restoreFtirResult({ outcome: { ...outcome, raw: 'x' } })).toBeNull()
    for (const broken of [
      { ...outcome.result, y_kind: 'counts' },
      { ...outcome.result, groups: undefined },
      { ...outcome.result, wavenumber: ['a'] },
    ]) {
      expect(restoreFtirResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('UV-Vis', () => {
  const outcome = {
    result: {
      y_kind: 'reflectance_percent',
      wavelength: [300, 301],
      smoothed: [1, 2],
      peaks: [],
      tauc: { energy: [4.12, 4.13], values: [0.5, 1] },
    },
    raw: [20, 10],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { wavelength: 'two_theta', intensity: 'intensity' },
      choices: { yKind: 'reflectance_percent' as const, transition: 'indirect' as const },
      values: { ...UVVIS_INITIAL_VALUES, fitLow: '3.2', fitHigh: '3.4' },
    }

    expect(restoreUvVisSettings(uvvisSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(restoreUvVisSettings({ choices: { transition: 'sideways' } }, dataset)).toEqual({
      columns: null,
      choices: UVVIS_INITIAL_CHOICES,
      values: UVVIS_INITIAL_VALUES,
    })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreUvVisResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreUvVisResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, y_kind: 'counts' },
      { ...outcome.result, tauc: null },
      { ...outcome.result, tauc: { energy: [1], values: ['a'] } },
      { ...outcome.result, smoothed: undefined },
    ]) {
      expect(restoreUvVisResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('PL', () => {
  const outcome = {
    result: {
      wavelength: [400, 401],
      corrected: [1, 2],
      energy: [3.09, 3.1],
      bands: [],
      components: [],
      excluded: [],
    },
    raw: [10, 20],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { wavelength: 'two_theta', intensity: 'intensity' },
      choices: {
        despike: true,
        baseline: 'arpls' as const,
        shape: 'lorentzian' as const,
        axis: 'wavelength' as const,
      },
      values: { ...PL_INITIAL_VALUES, excitation: '325' },
    }

    expect(restorePlSettings(plSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(restorePlSettings({ choices: { despike: 'yes', shape: 'voigt' } }, dataset)).toEqual({
      columns: null,
      choices: PL_INITIAL_CHOICES,
      values: PL_INITIAL_VALUES,
    })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restorePlResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restorePlResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, bands: null },
      { ...outcome.result, energy: ['a'] },
      { ...outcome.result, excluded: undefined },
    ]) {
      expect(restorePlResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('XPS', () => {
  const outcome = {
    result: {
      mode: 'region',
      energy: [284, 285],
      intensity: [10, 20],
      background: [5, 6],
      peaks: [],
      elements: [],
      bands: [],
      components: [],
    },
    raw: [10, 20],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { energy: 'two_theta', intensity: 'intensity' },
      choices: {
        mode: 'region' as const,
        source: 'mg' as const,
        axis: 'kinetic' as const,
        charge: 'manual' as const,
        background: 'linear' as const,
      },
      values: { ...XPS_INITIAL_VALUES, c1s: '287.1', positions: '284.8, 286.3' },
    }

    expect(restoreXpsSettings(xpsSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreXpsSettings({ choices: { mode: 'wide', background: 'tougaard' } }, dataset),
    ).toEqual({ columns: null, choices: XPS_INITIAL_CHOICES, values: XPS_INITIAL_VALUES })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreXpsResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreXpsResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, mode: 'depth' },
      { ...outcome.result, energy: ['a'] },
      { ...outcome.result, elements: undefined },
    ]) {
      expect(restoreXpsResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('EDS', () => {
  const outcome = {
    result: {
      energy: [0.5, 8],
      counts: [10, 20],
      background: [5, 6],
      fit: [10, 20],
      peaks: [],
      elements: [],
    },
    raw: [10, 20],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { energy: 'two_theta', intensity: 'intensity' },
      choices: { unit: 'ev' as const, calibration: 'keep' as const },
      values: { ...EDS_INITIAL_VALUES, beam: '20', elements: 'Cu, Zn' },
    }

    expect(restoreEdsSettings(edsSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(restoreEdsSettings({ choices: { unit: 'MeV', calibration: 'maybe' } }, dataset)).toEqual(
      {
        columns: null,
        choices: EDS_INITIAL_CHOICES,
        values: EDS_INITIAL_VALUES,
      },
    )
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreEdsResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreEdsResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, counts: ['a'] },
      { ...outcome.result, elements: undefined },
    ]) {
      expect(restoreEdsResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('XAS', () => {
  const outcome = {
    result: {
      e0: 8979,
      energy: [8900, 9000],
      mu: [0.3, 1.3],
      flattened: [0, 1],
      k: [],
      r: [],
      edges: [],
      peaks: [],
    },
    raw: [0.3, 1.3],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { energy: 'two_theta', intensity: 'intensity' },
      choices: { unit: 'kev' as const, kweight: '3' as const, order: '1' as const },
      values: { ...XAS_INITIAL_VALUES, e0: '8979', kmax: '12' },
    }

    expect(restoreXasSettings(xasSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreXasSettings({ choices: { unit: 'J', kweight: '7', order: 'cubic' } }, dataset),
    ).toEqual({
      columns: null,
      choices: XAS_INITIAL_CHOICES,
      values: XAS_INITIAL_VALUES,
    })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreXasResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreXasResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, e0: 'high' },
      { ...outcome.result, k: undefined },
      { ...outcome.result, edges: 3 },
    ]) {
      expect(restoreXasResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('NMR', () => {
  const outcome = {
    result: {
      shift: [0, 5, 10],
      intensity: [0, 1, 0],
      baseline: [0, 0, 0],
      frequency: 400.13,
      signals: [],
      lines: [],
      data_line: '¹H NMR (400 MHz) δ no signals.',
    },
    raw: [0, 1, 0],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { shift: 'two_theta', intensity: 'intensity' },
      choices: {
        nucleus: '13c' as const,
        unit: 'hz' as const,
        solvent: 'dmso-d6' as const,
        reference: 'standard' as const,
        baseline: 'none' as const,
      },
      values: { ...NMR_INITIAL_VALUES, frequency: '100.6', integralReference: '39.5' },
    }

    expect(restoreNmrSettings(nmrSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreNmrSettings(
        { choices: { nucleus: '15n', unit: 'kHz', solvent: 'thf', reference: 'x', baseline: 2 } },
        dataset,
      ),
    ).toEqual({ columns: null, choices: NMR_INITIAL_CHOICES, values: NMR_INITIAL_VALUES })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreNmrResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreNmrResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, data_line: 3 },
      { ...outcome.result, shift: undefined },
      { ...outcome.result, signals: 'none' },
    ]) {
      expect(restoreNmrResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('MS', () => {
  const outcome = {
    result: {
      mz: [195.0, 195.0879],
      intensity: [0, 1000],
      mode: 'profile',
      base_mz: 195.0879,
      peaks: [],
      clusters: [],
      neutral_masses: [],
    },
    raw: [0, 1000],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { mz: 'two_theta', intensity: 'intensity' },
      choices: { polarity: 'negative' as const, mode: 'centroid' as const, unit: 'da' as const },
      values: { ...MS_INITIAL_VALUES, formula: 'C7H6O2', tolerance: '0.4' },
    }

    expect(restoreMsSettings(msSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreMsSettings({ choices: { polarity: 'both', mode: 7, unit: 'mmu' } }, dataset),
    ).toEqual({ columns: null, choices: MS_INITIAL_CHOICES, values: MS_INITIAL_VALUES })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreMsResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreMsResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, base_mz: 'x' },
      { ...outcome.result, mode: 'sticks' },
      { ...outcome.result, peaks: undefined },
    ]) {
      expect(restoreMsResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('thermal', () => {
  const tga = {
    result: {
      temperature: [30, 1000],
      mode: 'tga',
      tga: { mass: [100, 38], dtg: [0, 0], residue: 38, steps: [] },
      dsc: null,
    },
    raw: [10, 3.8],
  }
  const dsc = {
    result: {
      temperature: [30, 300],
      mode: 'dsc',
      tga: null,
      dsc: { heat_flow: [0, 0.1], heating_rate: 10, peaks: [] },
    },
    raw: [0, 0.1],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { temperature: 'two_theta', intensity: 'intensity' },
      choices: {
        mode: 'dsc' as const,
        temperatureUnit: 'k' as const,
        massUnit: 'mg' as const,
        flowUnit: 'mw' as const,
        endo: 'up' as const,
      },
      values: { ...THERMAL_INITIAL_VALUES, sampleMass: '5.2', tgStart: '60', tgEnd: '95' },
    }

    expect(restoreThermalSettings(thermalSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreThermalSettings(
        { choices: { mode: 'dta', temperatureUnit: 'F', flowUnit: 'J', endo: 'left' } },
        dataset,
      ),
    ).toEqual({
      columns: null,
      choices: THERMAL_INITIAL_CHOICES,
      values: THERMAL_INITIAL_VALUES,
    })
  })

  it('restores a saved TGA or DSC result, which never has a second identification', () => {
    expect(restoreThermalResult({ outcome: tga, identification: null })).toEqual({
      outcome: tga,
      identification: null,
    })
    expect(restoreThermalResult({ outcome: dsc, identification: null })).toEqual({
      outcome: dsc,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreThermalResult(null)).toBeNull()
    for (const broken of [
      { ...tga.result, temperature: 'hot' },
      { ...tga.result, mode: 'dsc' },
      { ...tga.result, tga: { ...tga.result.tga, steps: 3 } },
      { ...dsc.result, dsc: { ...dsc.result.dsc, heating_rate: null } },
    ]) {
      expect(restoreThermalResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})

describe('tpdr', () => {
  const outcome = {
    result: {
      temperature: [50, 800],
      signal: [2, 2.6],
      baseline: [2, 2.6],
      mode: 'tpr',
      range_temperature: [50, 800],
      corrected: [0, 0],
      peaks: [],
      components: [],
      total_area_time: 0,
    },
    raw: [2, 2.6],
  }

  it('saves and restores the columns, the choices and the typed values', () => {
    const state = {
      columns: { temperature: 'two_theta', intensity: 'intensity' },
      choices: {
        mode: 'tpd' as const,
        temperatureUnit: 'k' as const,
        baseline: 'none' as const,
        shape: 'lorentzian' as const,
        invert: 'yes' as const,
        shoulders: 'no' as const,
      },
      values: { ...TPDR_INITIAL_VALUES, positions: '210, 255', calibration: '1.2' },
    }

    expect(restoreTpdrSettings(tpdrSettings(state, true), dataset)).toEqual(state)
  })

  it('opens an old or damaged save with the defaults', () => {
    expect(
      restoreTpdrSettings(
        { choices: { mode: 'tpo', baseline: 'spline', shape: 'voigt', invert: true } },
        dataset,
      ),
    ).toEqual({ columns: null, choices: TPDR_INITIAL_CHOICES, values: TPDR_INITIAL_VALUES })
  })

  it('restores a saved result, which never has a second identification', () => {
    expect(restoreTpdrResult({ outcome, identification: null })).toEqual({
      outcome,
      identification: null,
    })
  })

  it('ignores a result that is not one', () => {
    expect(restoreTpdrResult(null)).toBeNull()
    for (const broken of [
      { ...outcome.result, mode: 'tpo' },
      { ...outcome.result, corrected: 'none' },
      { ...outcome.result, peaks: 2 },
      { ...outcome.result, total_area_time: null },
    ]) {
      expect(restoreTpdrResult({ outcome: { result: broken, raw: [1] } })).toBeNull()
    }
  })
})
