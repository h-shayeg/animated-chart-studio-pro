import { useTranslation } from 'react-i18next'

import {
  analyzeXps,
  type XpsAxis,
  type XpsBackground,
  type XpsCharge,
  type XpsMode,
  type XpsOptions,
  type XpsResult,
  type XpsSource,
} from '../api'
import {
  MIN_POINTS,
  checkXpsData,
  guessXpsColumns,
  guessXpsScan,
  type XpsColumns,
} from '../chart/xpsData'
import { readXpsOptions, type XpsChoices, type XpsFieldId } from '../chart/xpsOptions'
import { restoreXpsResult, restoreXpsSettings, xpsSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RibbonField, RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { INPUT_CLASS } from './spectrum/styles'
import { XpsResults } from './XpsResults'

const MODES: XpsMode[] = ['survey', 'region']
const SOURCES: XpsSource[] = ['al', 'mg']
const AXES: XpsAxis[] = ['binding', 'kinetic']
const CHARGES: XpsCharge[] = ['auto', 'manual', 'none']
const BACKGROUNDS: XpsBackground[] = ['shirley', 'linear', 'none']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'

// A field for a list typed as text: element symbols or positions.
function ListField({
  id,
  values,
  setField,
}: {
  id: 'elements' | 'positions'
  values: Record<XpsFieldId, string>
  setField: (id: XpsFieldId, value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <RibbonField label={t(`xps.fields.${id}`)}>
      <input
        type="text"
        dir="ltr"
        value={values[id]}
        placeholder={id === 'elements' ? 'Ti, O, C' : '284.8, 286.3'}
        onChange={(event) => setField(id, event.target.value)}
        className={`${INPUT_CLASS} w-32`}
      />
    </RibbonField>
  )
}

function XpsSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<XpsChoices, XpsFieldId>) {
  const { t } = useTranslation()
  const survey = choices.mode === 'survey'
  const peakFields: FieldSpec<XpsFieldId>[] = [
    { id: 'smoothing', step: '2' },
    { id: 'prominence', step: '0.5' },
  ]
  const ownFields: FieldSpec<XpsFieldId>[] = survey
    ? [
        { id: 'tolerance', step: '0.5' },
        { id: 'keExponent', step: '0.1' },
      ]
    : [
        { id: 'lorentzian', step: '10' },
        { id: 'stateTolerance', step: '0.1' },
      ]

  return (
    <>
      <RibbonGroup label={t('xps.groups.scan')}>
        <ChoiceButtons
          accent="sky"
          label={t('xps.mode')}
          options={MODES}
          value={choices.mode}
          text={(option) => t(`xps.modeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, mode: option })}
        />
        <ChoiceButtons
          accent="sky"
          label={t('xps.source')}
          options={SOURCES}
          value={choices.source}
          text={(option) => t(`xps.sourceOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, source: option })}
        />
        <ChoiceButtons
          accent="sky"
          label={t('xps.axis')}
          options={AXES}
          value={choices.axis}
          text={(option) => t(`xps.axisOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, axis: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('xps.groups.charge')}>
        <div className="space-y-1">
          <ChoiceButtons
            accent="sky"
            label={t('xps.chargeChoice')}
            options={CHARGES}
            value={choices.charge}
            text={(option) => t(`xps.chargeOption.${option}`)}
            onChange={(option) => setChoices({ ...choices, charge: option })}
          />
          <p className={HINT_CLASS}>{t('xps.hints.charge')}</p>
        </div>
        {choices.charge === 'manual' ? (
          <FieldInputs
            tool="xps"
            fields={[{ id: 'c1s', step: '0.1' }]}
            values={values}
            onChange={setField}
          />
        ) : null}
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <ChoiceButtons
          accent="sky"
          label={t('xps.background')}
          options={BACKGROUNDS}
          value={choices.background}
          text={(option) => t(`xps.backgroundOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, background: option })}
        />
        <FieldInputs tool="xps" fields={peakFields} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t(survey ? 'xps.groups.elements' : 'xps.groups.components')}>
        <FieldInputs tool="xps" fields={ownFields} values={values} onChange={setField} />
        <div className="space-y-1">
          <ListField id={survey ? 'elements' : 'positions'} values={values} setField={setField} />
          <p className={HINT_CLASS}>{t(survey ? 'xps.hints.elements' : 'xps.hints.positions')}</p>
        </div>
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<XpsResult, null>) {
  return <XpsResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// X-ray photoelectron spectroscopy: a survey's elements and atomic percent, or a region's
// components and their possible chemical states.
const XPS: SpectrumTool<XpsColumns, XpsChoices, XpsFieldId, XpsOptions, XpsResult, null> = {
  id: 'xps',
  label: 'XPS',
  accent: 'sky',
  xColumn: 'energy',
  text: {
    xColumn: 'xps.energyColumn',
    intensityColumn: 'xps.intensityColumn',
    problems: 'xps.problems',
    empty: 'xps.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessXpsColumns,
  // A wide scan is a survey, a narrow one a region; a kinetic-energy column is read as such.
  guessChoices: (dataset, columns, choices) => {
    const scan = guessXpsScan(dataset, columns)
    return { ...choices, mode: scan.mode, axis: scan.axis }
  },
  checkData: checkXpsData,
  restoreSettings: restoreXpsSettings,
  settings: xpsSettings,
  restoreResult: restoreXpsResult,
  readOptions: readXpsOptions,
  analyze: analyzeXps,
  xValues: (result) => result.energy,
  Settings: XpsSettings,
  Results,
}

export function XpsWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={XPS} opened={opened} />
}
