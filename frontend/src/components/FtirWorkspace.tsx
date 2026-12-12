import { useTranslation } from 'react-i18next'

import { analyzeFtir, type FtirOptions, type FtirResult, type FtirYKind } from '../api'
import {
  MIN_POINTS,
  checkFtirData,
  guessFtirColumns,
  guessYKind,
  type FtirColumns,
} from '../chart/ftirData'
import {
  readFtirOptions,
  type FtirBaseline,
  type FtirChoices,
  type FtirFieldId,
} from '../chart/ftirOptions'
import {
  FTIR_Y_KINDS,
  ftirSettings,
  restoreFtirResult,
  restoreFtirSettings,
} from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { FtirResults } from './FtirResults'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'

const BASELINE_METHODS: FtirBaseline[] = ['rubberband', 'arpls', 'none']
const PEAK_FIELDS: FieldSpec<FtirFieldId>[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '1' },
]
const GROUP_FIELDS: FieldSpec<FtirFieldId>[] = [{ id: 'tolerance', step: '1' }]

function FtirSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<FtirChoices, FtirFieldId>) {
  const { t } = useTranslation()
  // The stiffness belongs to the smooth baseline only.
  const prepareFields: FieldSpec<FtirFieldId>[] = [{ id: 'smoothing', step: '2' }]
  if (choices.baseline === 'arpls') prepareFields.push({ id: 'baselineSmoothness', step: '0.5' })

  return (
    <>
      <RibbonGroup label={t('spectra.groups.prepare')}>
        <ChoiceButtons<FtirYKind>
          accent="rose"
          label={t('ftir.yKind')}
          options={[...FTIR_Y_KINDS]}
          value={choices.yKind}
          text={(option) => t(`ftir.yKindOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, yKind: option })}
        />
        <ChoiceButtons
          accent="rose"
          label={t('ftir.baseline')}
          options={BASELINE_METHODS}
          value={choices.baseline}
          text={(option) => t(`ftir.baselineMethod.${option}`)}
          onChange={(option) => setChoices({ ...choices, baseline: option })}
        />
        <FieldInputs tool="ftir" fields={prepareFields} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <FieldInputs tool="ftir" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.identify')}>
        <FieldInputs tool="ftir" fields={GROUP_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<FtirResult, null>) {
  return <FtirResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// FTIR: transmittance to absorbance, a baseline, peaks and the functional groups that explain them.
const FTIR: SpectrumTool<FtirColumns, FtirChoices, FtirFieldId, FtirOptions, FtirResult, null> = {
  id: 'ftir',
  label: 'FTIR',
  accent: 'rose',
  xColumn: 'wavenumber',
  text: {
    xColumn: 'ftir.wavenumberColumn',
    intensityColumn: 'ftir.intensityColumn',
    problems: 'ftir.problems',
    empty: 'ftir.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessFtirColumns,
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    yKind: guessYKind(dataset, columns.intensity),
  }),
  checkData: checkFtirData,
  restoreSettings: restoreFtirSettings,
  settings: ftirSettings,
  restoreResult: restoreFtirResult,
  readOptions: readFtirOptions,
  analyze: analyzeFtir,
  xValues: (result) => result.wavenumber,
  Settings: FtirSettings,
  Results,
}

export function FtirWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={FTIR} opened={opened} />
}
