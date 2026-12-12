import { useTranslation } from 'react-i18next'

import {
  analyzeXrd,
  identifyXrd,
  type XrdIdentifyResult,
  type XrdOptions,
  type XrdResult,
} from '../api'
import { MIN_POINTS, checkXrdData, guessColumns, type XrdColumns } from '../chart/xrdData'
import { readOptions, readTolerance, type BaselineMethod, type FieldId } from '../chart/xrdOptions'
import { restoreXrdResult, restoreXrdSettings, xrdSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { XrdResults } from './XrdResults'

interface XrdChoices {
  baseline: BaselineMethod
}

const BASELINE_METHODS: BaselineMethod[] = ['snip', 'none']
const PREPARE_FIELDS: FieldSpec<FieldId>[] = [
  { id: 'smoothing', step: '2' },
  { id: 'baselineWindow', step: '0.5' },
]
const PEAK_FIELDS: FieldSpec<FieldId>[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '0.05' },
]
const CALCULATE_FIELDS: FieldSpec<FieldId>[] = [
  { id: 'wavelength', step: '0.0001' },
  { id: 'shape', step: '0.01' },
  { id: 'instrument', step: '0.01' },
]
const IDENTIFY_FIELDS: FieldSpec<FieldId>[] = [{ id: 'tolerance', step: '0.05' }]

function XrdSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<XrdChoices, FieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('spectra.groups.prepare')}>
        <ChoiceButtons
          accent="indigo"
          label={t('xrd.baseline')}
          options={BASELINE_METHODS}
          value={choices.baseline}
          text={(method) => t(`xrd.baselineMethod.${method}`)}
          onChange={(baseline) => setChoices({ baseline })}
        />
        <FieldInputs tool="xrd" fields={PREPARE_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.peaks')}>
        <FieldInputs tool="xrd" fields={PEAK_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.calculate')}>
        <FieldInputs tool="xrd" fields={CALCULATE_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
      <RibbonGroup label={t('spectra.groups.identify')}>
        <FieldInputs tool="xrd" fields={IDENTIFY_FIELDS} values={values} onChange={setField} />
      </RibbonGroup>
    </>
  )
}

// X-ray diffraction: the d-spacings, crystallite sizes and phases of a pattern.
const XRD: SpectrumTool<XrdColumns, XrdChoices, FieldId, XrdOptions, XrdResult, XrdIdentifyResult> =
  {
    id: 'xrd',
    label: 'XRD',
    accent: 'indigo',
    xColumn: 'angle',
    text: {
      xColumn: 'xrd.angleColumn',
      intensityColumn: 'xrd.intensityColumn',
      problems: 'spectra.problems',
      empty: 'spectra.empty',
    },
    minPoints: MIN_POINTS,
    guessColumns,
    checkData: checkXrdData,
    restoreSettings: (saved, dataset) => {
      const { columns, baseline, values } = restoreXrdSettings(saved, dataset)
      return { columns, choices: { baseline }, values }
    },
    settings: ({ columns, choices, values }, header) =>
      xrdSettings({ columns, baseline: choices.baseline, values }, header),
    restoreResult: restoreXrdResult,
    readOptions: (values, choices) => readOptions(values, choices.baseline),
    readTolerance,
    analyze: analyzeXrd,
    xValues: (result) => result.two_theta,
    identify: (result, options, range, tolerance) =>
      identifyXrd(result.peaks, options.wavelength, range, tolerance),
    Settings: XrdSettings,
    Results: XrdResults,
  }

export function XrdWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={XRD} opened={opened} />
}
