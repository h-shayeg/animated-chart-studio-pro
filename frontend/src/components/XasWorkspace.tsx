import { useTranslation } from 'react-i18next'

import { analyzeXas, type XasOptions, type XasResult, type XasUnit } from '../api'
import {
  MIN_POINTS,
  checkXasData,
  guessXasColumns,
  guessXasUnit,
  type XasColumns,
} from '../chart/xasData'
import {
  readXasOptions,
  type XasChoices,
  type XasFieldId,
  type XasOrder,
  type XasWeight,
} from '../chart/xasOptions'
import { restoreXasResult, restoreXasSettings, xasSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { XasResults } from './XasResults'

const UNITS: XasUnit[] = ['ev', 'kev']
const WEIGHTS: XasWeight[] = ['1', '2', '3']
const ORDERS: XasOrder[] = ['auto', '0', '1', '2']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'
const NORMALIZATION_FIELDS: FieldSpec<XasFieldId>[] = [
  { id: 'pre1', step: '10' },
  { id: 'pre2', step: '10' },
  { id: 'norm1', step: '10' },
  { id: 'norm2', step: '50' },
]
const EXAFS_FIELDS: FieldSpec<XasFieldId>[] = [
  { id: 'rbkg', step: '0.1' },
  { id: 'kmin', step: '0.5' },
  { id: 'kmax', step: '0.5' },
  { id: 'dk', step: '0.5' },
]

function XasSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<XasChoices, XasFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('xas.groups.edge')}>
        <div className="space-y-1">
          <FieldInputs
            tool="xas"
            fields={[{ id: 'e0', step: '0.5' }]}
            values={values}
            onChange={setField}
          />
          <p className={HINT_CLASS}>{t('xas.hints.e0')}</p>
        </div>
        <ChoiceButtons
          accent="orange"
          label={t('xas.unit')}
          options={UNITS}
          value={choices.unit}
          text={(option) => t(`xas.unitOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, unit: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('xas.groups.normalization')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs
              tool="xas"
              fields={NORMALIZATION_FIELDS}
              values={values}
              onChange={setField}
            />
          </div>
          <p className={HINT_CLASS}>{t('xas.hints.ranges')}</p>
        </div>
        <ChoiceButtons
          accent="orange"
          label={t('xas.order')}
          options={ORDERS}
          value={choices.order}
          text={(option) => t(`xas.orderOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, order: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('xas.groups.exafs')}>
        <FieldInputs tool="xas" fields={EXAFS_FIELDS} values={values} onChange={setField} />
        <ChoiceButtons
          accent="orange"
          label={t('xas.kweight')}
          options={WEIGHTS}
          value={choices.kweight}
          text={(option) => t(`xas.kweightOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, kweight: option })}
        />
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<XasResult, null>) {
  return <XasResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// X-ray absorption spectroscopy: the edge with its normalisation and white line, and the EXAFS
// with its Fourier transform.
const XAS: SpectrumTool<XasColumns, XasChoices, XasFieldId, XasOptions, XasResult, null> = {
  id: 'xas',
  label: 'XAS',
  accent: 'orange',
  xColumn: 'energy',
  text: {
    xColumn: 'xas.energyColumn',
    intensityColumn: 'xas.intensityColumn',
    problems: 'xas.problems',
    empty: 'xas.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessXasColumns,
  // eV or keV, from the column name or the size of the energies.
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    unit: guessXasUnit(dataset, columns),
  }),
  checkData: checkXasData,
  restoreSettings: restoreXasSettings,
  settings: xasSettings,
  restoreResult: restoreXasResult,
  readOptions: readXasOptions,
  analyze: analyzeXas,
  xValues: (result) => result.energy,
  Settings: XasSettings,
  Results,
}

export function XasWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={XAS} opened={opened} />
}
