import { useTranslation } from 'react-i18next'

import { analyzePl, type PlAxis, type PlOptions, type PlResult, type PlShape } from '../api'
import { MIN_POINTS, checkPlData, guessPlColumns, type PlColumns } from '../chart/plData'
import { readPlOptions, type PlBaseline, type PlChoices, type PlFieldId } from '../chart/plOptions'
import { plSettings, restorePlResult, restorePlSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { PlResults } from './PlResults'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'

const BASELINES: PlBaseline[] = ['offset', 'arpls', 'none']
const SHAPES: PlShape[] = ['gaussian', 'lorentzian', 'none']
const AXES: PlAxis[] = ['energy', 'wavelength']
const PEAK_FIELDS: FieldSpec<PlFieldId>[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '1' },
]
const LIGHT_FIELDS: FieldSpec<PlFieldId>[] = [{ id: 'excitation', step: '1' }]

function PlSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<PlChoices, PlFieldId>) {
  const { t } = useTranslation()
  // Each setting shows only when the choice it belongs to is made.
  const prepareFields: FieldSpec<PlFieldId>[] = [{ id: 'smoothing', step: '2' }]
  if (choices.despike) prepareFields.push({ id: 'despikeThreshold', step: '1' })
  if (choices.baseline === 'arpls') prepareFields.push({ id: 'baselineSmoothness', step: '0.5' })

  return (
    <>
      <RibbonGroup label={t('spectra.groups.prepare')}>
        <label className="flex max-w-36 items-center gap-2 text-xs" title={t('pl.despikeHint')}>
          <input
            type="checkbox"
            checked={choices.despike}
            onChange={(event) => setChoices({ ...choices, despike: event.target.checked })}
          />
          <span>{t('pl.despike')}</span>
        </label>
        <ChoiceButtons
          accent="emerald"
          label={t('pl.baseline')}
          options={BASELINES}
          value={choices.baseline}
          text={(option) => t(`pl.baselineMethod.${option}`)}
          onChange={(option) => setChoices({ ...choices, baseline: option })}
        />
        <FieldInputs tool="pl" fields={prepareFields} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <FieldInputs tool="pl" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('pl.groups.bands')}>
        <ChoiceButtons
          accent="emerald"
          label={t('pl.shape')}
          options={SHAPES}
          value={choices.shape}
          text={(option) => t(`pl.shapeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, shape: option })}
        />
        {choices.shape === 'none' ? null : (
          <ChoiceButtons
            accent="emerald"
            label={t('pl.axis')}
            options={AXES}
            value={choices.axis}
            text={(option) => t(`pl.axisOption.${option}`)}
            onChange={(option) => setChoices({ ...choices, axis: option })}
          />
        )}
      </RibbonGroup>
      <RibbonGroup label={t('pl.groups.light')}>
        <div className="space-y-1">
          <FieldInputs tool="pl" fields={LIGHT_FIELDS} values={values} onChange={setField} />
          <p className="max-w-56 text-xs text-slate-500 dark:text-slate-400">
            {t('pl.excitationHint')}
          </p>
        </div>
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<PlResult, null>) {
  return <PlResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// Photoluminescence: the emission bands, fitted on the energy axis, and the excitation light.
const PL: SpectrumTool<PlColumns, PlChoices, PlFieldId, PlOptions, PlResult, null> = {
  id: 'pl',
  label: 'PL',
  accent: 'emerald',
  xColumn: 'wavelength',
  text: {
    xColumn: 'pl.wavelengthColumn',
    intensityColumn: 'pl.intensityColumn',
    problems: 'pl.problems',
    empty: 'pl.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessPlColumns,
  checkData: checkPlData,
  restoreSettings: restorePlSettings,
  settings: plSettings,
  restoreResult: restorePlResult,
  readOptions: readPlOptions,
  analyze: analyzePl,
  xValues: (result) => result.wavelength,
  Settings: PlSettings,
  Results,
}

export function PlWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={PL} opened={opened} />
}
