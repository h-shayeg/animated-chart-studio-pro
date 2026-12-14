import { useTranslation } from 'react-i18next'

import {
  analyzeMs,
  type MsMode,
  type MsOptions,
  type MsPolarity,
  type MsResult,
  type MsToleranceUnit,
} from '../api'
import { MIN_POINTS, checkMsData, guessMsColumns, type MsColumns } from '../chart/msData'
import { readMsOptions, type MsChoices, type MsFieldId } from '../chart/msOptions'
import { msSettings, restoreMsResult, restoreMsSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { MsResults } from './MsResults'
import { RibbonField, RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { INPUT_CLASS } from './spectrum/styles'

const POLARITIES: MsPolarity[] = ['positive', 'negative']
const MODES: MsMode[] = ['auto', 'profile', 'centroid']
const UNITS: MsToleranceUnit[] = ['ppm', 'da']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'
const PEAK_FIELDS: FieldSpec<MsFieldId>[] = [
  { id: 'minIntensity', step: '0.5' },
  { id: 'maxCharge', step: '1' },
]

function MsSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<MsChoices, MsFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('ms.groups.spectrum')}>
        <ChoiceButtons
          accent="blue"
          label={t('ms.polarity')}
          options={POLARITIES}
          value={choices.polarity}
          text={(option) => t(`ms.polarityOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, polarity: option })}
        />
        <ChoiceButtons
          accent="blue"
          label={t('ms.mode')}
          options={MODES}
          value={choices.mode}
          text={(option) => t(`ms.modeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, mode: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('ms.groups.peaks')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs
              tool="ms"
              fields={[{ id: 'tolerance', step: '1' }]}
              values={values}
              onChange={setField}
            />
            <ChoiceButtons
              accent="blue"
              label={t('ms.unit')}
              options={UNITS}
              value={choices.unit}
              text={(option) => t(`ms.unitOption.${option}`)}
              onChange={(option) => setChoices({ ...choices, unit: option })}
            />
          </div>
          <p className={HINT_CLASS}>{t('ms.hints.tolerance')}</p>
        </div>
        <FieldInputs tool="ms" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('ms.groups.formula')}>
        <div className="space-y-1">
          <RibbonField label={t('ms.fields.formula')}>
            <input
              type="text"
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              value={values.formula}
              onChange={(event) => setField('formula', event.target.value)}
              className={`${INPUT_CLASS} w-44`}
            />
          </RibbonField>
          <p className={HINT_CLASS}>{t('ms.hints.formula')}</p>
        </div>
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<MsResult, null>) {
  return <MsResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// Mass spectrometry: peaks, isotope clusters and charges, neutral masses from pairs of adducts,
// and a formula's adducts with their isotope patterns.
const MS: SpectrumTool<MsColumns, MsChoices, MsFieldId, MsOptions, MsResult, null> = {
  id: 'ms',
  label: 'MS',
  accent: 'blue',
  xColumn: 'mz',
  text: {
    xColumn: 'ms.mzColumn',
    intensityColumn: 'ms.intensityColumn',
    problems: 'ms.problems',
    empty: 'ms.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessMsColumns,
  checkData: checkMsData,
  restoreSettings: restoreMsSettings,
  settings: msSettings,
  restoreResult: restoreMsResult,
  readOptions: readMsOptions,
  analyze: analyzeMs,
  xValues: (result) => result.mz,
  Settings: MsSettings,
  Results,
}

export function MsWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={MS} opened={opened} />
}
