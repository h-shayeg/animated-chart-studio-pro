import { useTranslation } from 'react-i18next'

import {
  analyzeTpdr,
  type TemperatureUnit,
  type TpdrBaseline,
  type TpdrMode,
  type TpdrOptions,
  type TpdrResult,
  type TpdrShape,
} from '../api'
import {
  MIN_POINTS,
  checkTpdrData,
  guessTemperatureUnit,
  guessTpdrColumns,
  guessTpdrMode,
  type TpdrColumns,
} from '../chart/tpdrData'
import {
  readTpdrOptions,
  type TpdrChoices,
  type TpdrFieldId,
  type YesNo,
} from '../chart/tpdrOptions'
import { restoreTpdrResult, restoreTpdrSettings, tpdrSettings } from '../projects/restore'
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
import { TpdrResults } from './TpdrResults'

const MODES: TpdrMode[] = ['tpr', 'tpd']
const TEMPERATURE_UNITS: TemperatureUnit[] = ['c', 'k']
const BASELINES: TpdrBaseline[] = ['linear', 'none']
const SHAPES: TpdrShape[] = ['gaussian', 'lorentzian']
const YES_NO: YesNo[] = ['no', 'yes']
const SHOULDERS: YesNo[] = ['yes', 'no']
const HINT_CLASS = 'max-w-64 text-xs text-slate-500 dark:text-slate-400'
const RANGE_FIELDS: FieldSpec<TpdrFieldId>[] = [
  { id: 'rangeStart', step: '10' },
  { id: 'rangeEnd', step: '10' },
]
const PEAK_FIELDS: FieldSpec<TpdrFieldId>[] = [
  { id: 'smoothing', step: '1' },
  { id: 'minProminence', step: '1' },
]
const AMOUNT_FIELDS: FieldSpec<TpdrFieldId>[] = [
  { id: 'calibration', step: '0.1' },
  { id: 'sampleMass', step: '1' },
]

function TpdrSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<TpdrChoices, TpdrFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('tpdr.groups.measurement')}>
        <ChoiceButtons
          accent="purple"
          label={t('tpdr.mode')}
          options={MODES}
          value={choices.mode}
          text={(option) => t(`tpdr.modeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, mode: option })}
        />
        <ChoiceButtons
          accent="purple"
          label={t('tpdr.temperatureUnit')}
          options={TEMPERATURE_UNITS}
          value={choices.temperatureUnit}
          text={(option) => t(`tpdr.temperatureUnitOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, temperatureUnit: option })}
        />
        <ChoiceButtons
          accent="purple"
          label={t('tpdr.invert')}
          options={YES_NO}
          value={choices.invert}
          text={(option) => t(`tpdr.invertOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, invert: option })}
        />
        <FieldInputs
          tool="tpdr"
          fields={[{ id: 'heatingRate', step: '1' }]}
          values={values}
          onChange={setField}
        />
      </RibbonGroup>
      <RibbonGroup label={t('tpdr.groups.range')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs tool="tpdr" fields={RANGE_FIELDS} values={values} onChange={setField} />
            <ChoiceButtons
              accent="purple"
              label={t('tpdr.baseline')}
              options={BASELINES}
              value={choices.baseline}
              text={(option) => t(`tpdr.baselineOption.${option}`)}
              onChange={(option) => setChoices({ ...choices, baseline: option })}
            />
          </div>
          <p className={HINT_CLASS}>{t('tpdr.hints.range')}</p>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t('tpdr.groups.components')}>
        <ChoiceButtons
          accent="purple"
          label={t('tpdr.shape')}
          options={SHAPES}
          value={choices.shape}
          text={(option) => t(`tpdr.shapeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, shape: option })}
        />
        <ChoiceButtons
          accent="purple"
          label={t('tpdr.shoulders')}
          options={SHOULDERS}
          value={choices.shoulders}
          text={(option) => t(`tpdr.shouldersOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, shoulders: option })}
        />
        <FieldInputs tool="tpdr" fields={PEAK_FIELDS} values={values} onChange={setField} />
        <div className="space-y-1">
          <RibbonField label={t('tpdr.fields.positions')}>
            <input
              type="text"
              dir="ltr"
              inputMode="decimal"
              value={values.positions}
              onChange={(event) => setField('positions', event.target.value)}
              className={`${INPUT_CLASS} w-40`}
            />
          </RibbonField>
          <p className={HINT_CLASS}>{t('tpdr.hints.positions')}</p>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t('tpdr.groups.amounts')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs tool="tpdr" fields={AMOUNT_FIELDS} values={values} onChange={setField} />
          </div>
          <p className={HINT_CLASS}>{t('tpdr.hints.calibration')}</p>
        </div>
        {choices.mode === 'tpd' ? (
          <div className="space-y-1">
            <FieldInputs
              tool="tpdr"
              fields={[{ id: 'prefactor', step: 'any' }]}
              values={values}
              onChange={setField}
            />
            <p className={HINT_CLASS}>{t('tpdr.hints.prefactor')}</p>
          </div>
        ) : null}
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<TpdrResult, null>) {
  return <TpdrResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// TPR and TPD: the signal less its baseline, split into components with their tops, areas,
// amounts of gas and, for TPD, Redhead's activation energies.
const TPDR: SpectrumTool<TpdrColumns, TpdrChoices, TpdrFieldId, TpdrOptions, TpdrResult, null> = {
  id: 'tpdr',
  label: 'TPD/TPR',
  accent: 'purple',
  xColumn: 'temperature',
  text: {
    xColumn: 'tpdr.temperatureColumn',
    intensityColumn: 'tpdr.intensityColumn',
    problems: 'tpdr.problems',
    empty: 'tpdr.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessTpdrColumns,
  // TPD or TPR from the file's name, and the temperature unit from its column.
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    mode: guessTpdrMode(dataset.filename, choices.mode),
    temperatureUnit: guessTemperatureUnit(columns),
  }),
  checkData: checkTpdrData,
  restoreSettings: restoreTpdrSettings,
  settings: tpdrSettings,
  restoreResult: restoreTpdrResult,
  readOptions: readTpdrOptions,
  analyze: analyzeTpdr,
  xValues: (result) => result.temperature,
  Settings: TpdrSettings,
  Results,
}

export function TpdrWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={TPDR} opened={opened} />
}
