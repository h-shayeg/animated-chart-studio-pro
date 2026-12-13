import { useTranslation } from 'react-i18next'

import {
  analyzeUvVis,
  type UvVisOptions,
  type UvVisResult,
  type UvVisTransition,
  type UvVisYKind,
} from '../api'
import {
  MIN_POINTS,
  checkUvVisData,
  guessUvVisColumns,
  guessUvVisYKind,
  type UvVisColumns,
} from '../chart/uvvisData'
import {
  isReflectance,
  readUvVisOptions,
  type UvVisChoices,
  type UvVisFieldId,
} from '../chart/uvvisOptions'
import {
  UVVIS_TRANSITIONS,
  UVVIS_Y_KINDS,
  restoreUvVisResult,
  restoreUvVisSettings,
  uvvisSettings,
} from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { UvVisResults } from './UvVisResults'

const PREPARE_FIELDS: FieldSpec<UvVisFieldId>[] = [{ id: 'smoothing', step: '2' }]
const PEAK_FIELDS: FieldSpec<UvVisFieldId>[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '1' },
]
const GAP_FIELDS: FieldSpec<UvVisFieldId>[] = [
  { id: 'fitLow', step: '0.01' },
  { id: 'fitHigh', step: '0.01' },
]
const BEER_FIELDS: FieldSpec<UvVisFieldId>[] = [
  { id: 'epsilon', step: '100' },
  { id: 'pathLength', step: '0.1' },
  { id: 'concentrationWavelength', step: '1' },
]

function UvVisSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<UvVisChoices, UvVisFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('spectra.groups.prepare')}>
        <ChoiceButtons<UvVisYKind>
          accent="violet"
          label={t('uvvis.yKind')}
          options={[...UVVIS_Y_KINDS]}
          value={choices.yKind}
          text={(option) => t(`uvvis.yKindOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, yKind: option })}
        />
        <FieldInputs tool="uvvis" fields={PREPARE_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <FieldInputs tool="uvvis" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('uvvis.groups.bandGap')}>
        <ChoiceButtons<UvVisTransition>
          accent="violet"
          label={t('uvvis.transition')}
          options={[...UVVIS_TRANSITIONS]}
          value={choices.transition}
          text={(option) => t(`uvvis.transitionOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, transition: option })}
        />
        <div className="space-y-1">
          <FieldInputs tool="uvvis" fields={GAP_FIELDS} values={values} onChange={setField} />
          <p className="max-w-56 text-xs text-slate-500 dark:text-slate-400">
            {t('uvvis.fitHint')}
          </p>
        </div>
      </RibbonGroup>
      {/* F(R) is not an absorbance, so a reflectance gives no concentration. */}
      {isReflectance(choices.yKind) ? null : (
        <RibbonGroup label={t('uvvis.groups.beerLambert')}>
          <FieldInputs tool="uvvis" fields={BEER_FIELDS} values={values} onChange={setField} />
        </RibbonGroup>
      )}
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<UvVisResult, null>) {
  return <UvVisResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// UV-Vis: absorbance or F(R), peaks, the Tauc plot and band gap, and the Beer–Lambert law.
const UVVIS: SpectrumTool<
  UvVisColumns,
  UvVisChoices,
  UvVisFieldId,
  UvVisOptions,
  UvVisResult,
  null
> = {
  id: 'uvvis',
  label: 'UV-Vis',
  accent: 'violet',
  xColumn: 'wavelength',
  text: {
    xColumn: 'uvvis.wavelengthColumn',
    intensityColumn: 'uvvis.intensityColumn',
    problems: 'uvvis.problems',
    empty: 'uvvis.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessUvVisColumns,
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    yKind: guessUvVisYKind(dataset, columns.intensity),
  }),
  checkData: checkUvVisData,
  restoreSettings: restoreUvVisSettings,
  settings: uvvisSettings,
  restoreResult: restoreUvVisResult,
  readOptions: readUvVisOptions,
  analyze: analyzeUvVis,
  xValues: (result) => result.wavelength,
  Settings: UvVisSettings,
  Results,
}

export function UvVisWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={UVVIS} opened={opened} />
}
