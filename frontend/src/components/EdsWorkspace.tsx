import { useTranslation } from 'react-i18next'

import { analyzeEds, type EdsOptions, type EdsResult, type EdsUnit } from '../api'
import {
  MIN_POINTS,
  checkEdsData,
  guessEdsColumns,
  guessEdsUnit,
  type EdsColumns,
} from '../chart/edsData'
import { readEdsOptions, type EdsChoices, type EdsFieldId } from '../chart/edsOptions'
import { edsSettings, restoreEdsResult, restoreEdsSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { EdsResults } from './EdsResults'
import { RibbonField, RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { INPUT_CLASS } from './spectrum/styles'

const UNITS: EdsUnit[] = ['kev', 'ev']
const CALIBRATIONS: EdsChoices['calibration'][] = ['auto', 'keep']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'
const INSTRUMENT_FIELDS: FieldSpec<EdsFieldId>[] = [
  { id: 'beam', step: '1' },
  { id: 'resolution', step: '5' },
  { id: 'takeoff', step: '5' },
]
const PEAK_FIELDS: FieldSpec<EdsFieldId>[] = [
  { id: 'smoothing', step: '2' },
  { id: 'prominence', step: '0.5' },
  { id: 'tolerance', step: '10' },
]

function EdsSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<EdsChoices, EdsFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('eds.groups.instrument')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs
              tool="eds"
              fields={INSTRUMENT_FIELDS}
              values={values}
              onChange={setField}
            />
          </div>
          <p className={HINT_CLASS}>{t('eds.hints.beam')}</p>
        </div>
        <ChoiceButtons
          accent="cyan"
          label={t('eds.unit')}
          options={UNITS}
          value={choices.unit}
          text={(option) => t(`eds.unitOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, unit: option })}
        />
        <ChoiceButtons
          accent="cyan"
          label={t('eds.calibration')}
          options={CALIBRATIONS}
          value={choices.calibration}
          text={(option) => t(`eds.calibrationOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, calibration: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('eds.groups.peaks')}>
        <FieldInputs tool="eds" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('eds.groups.elements')}>
        <div className="space-y-1">
          <RibbonField label={t('eds.fields.elements')}>
            <input
              type="text"
              dir="ltr"
              value={values.elements}
              placeholder="Cu, Zn, O"
              onChange={(event) => setField('elements', event.target.value)}
              className={`${INPUT_CLASS} w-32`}
            />
          </RibbonField>
          <p className={HINT_CLASS}>{t('eds.hints.elements')}</p>
        </div>
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<EdsResult, null>) {
  return <EdsResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// Energy-dispersive X-ray spectroscopy: the elements of a spectrum and their semi-quantitative
// composition.
const EDS: SpectrumTool<EdsColumns, EdsChoices, EdsFieldId, EdsOptions, EdsResult, null> = {
  id: 'eds',
  label: 'EDS',
  accent: 'cyan',
  xColumn: 'energy',
  text: {
    xColumn: 'eds.energyColumn',
    intensityColumn: 'eds.intensityColumn',
    problems: 'eds.problems',
    empty: 'eds.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessEdsColumns,
  // eV or keV, from the column name or the size of the energies.
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    unit: guessEdsUnit(dataset, columns),
  }),
  checkData: checkEdsData,
  restoreSettings: restoreEdsSettings,
  settings: edsSettings,
  restoreResult: restoreEdsResult,
  readOptions: readEdsOptions,
  analyze: analyzeEds,
  xValues: (result) => result.energy,
  Settings: EdsSettings,
  Results,
}

export function EdsWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={EDS} opened={opened} />
}
