import { useTranslation } from 'react-i18next'

import {
  analyzeRaman,
  identifyRaman,
  type RamanIdentifyResult,
  type RamanOptions,
  type RamanResult,
} from '../api'
import {
  MIN_POINTS,
  checkRamanData,
  guessRamanColumns,
  type RamanColumns,
} from '../chart/ramanData'
import {
  readRamanOptions,
  readRamanTolerance,
  type RamanBaseline,
  type RamanChoices,
  type RamanFieldId,
  type RamanShape,
} from '../chart/ramanOptions'
import { ramanSettings, restoreRamanResult, restoreRamanSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RamanResults } from './RamanResults'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'

const BASELINE_METHODS: RamanBaseline[] = ['arpls', 'snip', 'none']
const SHAPES: RamanShape[] = ['lorentzian', 'none']
const PEAK_FIELDS: FieldSpec<RamanFieldId>[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '1' },
]
const CALCULATE_FIELDS: FieldSpec<RamanFieldId>[] = [{ id: 'laser', step: '1' }]
const IDENTIFY_FIELDS: FieldSpec<RamanFieldId>[] = [{ id: 'tolerance', step: '1' }]

function RamanSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<RamanChoices, RamanFieldId>) {
  const { t } = useTranslation()
  // Only the fields of the chosen methods are shown.
  const prepareFields: FieldSpec<RamanFieldId>[] = [{ id: 'smoothing', step: '2' }]
  if (choices.baseline === 'arpls') prepareFields.push({ id: 'baselineSmoothness', step: '0.5' })
  if (choices.baseline === 'snip') prepareFields.push({ id: 'baselineWindow', step: '10' })
  if (choices.despike) prepareFields.push({ id: 'despikeThreshold', step: '1' })

  return (
    <>
      <RibbonGroup label={t('spectra.groups.prepare')}>
        <label className="flex max-w-36 items-center gap-2 text-xs" title={t('raman.despikeHint')}>
          <input
            type="checkbox"
            checked={choices.despike}
            onChange={(event) => setChoices({ ...choices, despike: event.target.checked })}
          />
          <span>{t('raman.despike')}</span>
        </label>
        <ChoiceButtons
          accent="teal"
          label={t('raman.baseline')}
          options={BASELINE_METHODS}
          value={choices.baseline}
          text={(option) => t(`raman.baselineMethod.${option}`)}
          onChange={(option) => setChoices({ ...choices, baseline: option })}
        />
        <FieldInputs tool="raman" fields={prepareFields} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <FieldInputs tool="raman" fields={PEAK_FIELDS} values={values} onChange={setField} />
        <ChoiceButtons
          accent="teal"
          label={t('raman.shape')}
          options={SHAPES}
          value={choices.shape}
          text={(option) => t(`raman.shapeMethod.${option}`)}
          onChange={(option) => setChoices({ ...choices, shape: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.calculate')}>
        <FieldInputs tool="raman" fields={CALCULATE_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.identify')}>
        <FieldInputs tool="raman" fields={IDENTIFY_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
    </>
  )
}

// Raman: spikes, baselines, fitted bands, carbon materials and their library matches.
const RAMAN: SpectrumTool<
  RamanColumns,
  RamanChoices,
  RamanFieldId,
  RamanOptions,
  RamanResult,
  RamanIdentifyResult
> = {
  id: 'raman',
  label: 'Raman',
  accent: 'teal',
  xColumn: 'shift',
  text: {
    xColumn: 'raman.shiftColumn',
    intensityColumn: 'raman.intensityColumn',
    problems: 'raman.problems',
    empty: 'raman.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessRamanColumns,
  checkData: checkRamanData,
  restoreSettings: restoreRamanSettings,
  settings: ramanSettings,
  restoreResult: restoreRamanResult,
  readOptions: readRamanOptions,
  readTolerance: readRamanTolerance,
  analyze: analyzeRaman,
  xValues: (result) => result.shift,
  identify: (result, _options, range, tolerance) => identifyRaman(result.peaks, range, tolerance),
  Settings: RamanSettings,
  Results: RamanResults,
}

export function RamanWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={RAMAN} opened={opened} />
}
