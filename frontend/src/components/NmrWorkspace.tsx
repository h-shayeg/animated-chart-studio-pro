import { useTranslation } from 'react-i18next'

import {
  analyzeNmr,
  type NmrBaseline,
  type NmrNucleus,
  type NmrOptions,
  type NmrReference,
  type NmrResult,
  type NmrSolvent,
  type NmrUnit,
} from '../api'
import {
  MIN_POINTS,
  checkNmrData,
  guessNmrColumns,
  guessNmrFrequency,
  guessNmrNucleus,
  guessNmrUnit,
  type NmrColumns,
} from '../chart/nmrData'
import { NMR_SOLVENTS, readNmrOptions, type NmrChoices, type NmrFieldId } from '../chart/nmrOptions'
import { restoreNmrResult, restoreNmrSettings, nmrSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { NmrResults } from './NmrResults'
import { RibbonField, RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { INPUT_CLASS } from './spectrum/styles'

const NUCLEI: NmrNucleus[] = ['1h', '13c', '19f', '31p']
const UNITS: NmrUnit[] = ['ppm', 'hz']
const REFERENCES: NmrReference[] = ['solvent', 'standard', 'none']
const BASELINES: NmrBaseline[] = ['auto', 'none']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'
const SIGNAL_FIELDS: FieldSpec<NmrFieldId>[] = [
  { id: 'maxCoupling', step: '1' },
  { id: 'minIntegral', step: '0.5' },
]
const INTEGRAL_FIELDS: FieldSpec<NmrFieldId>[] = [
  { id: 'integralReference', step: '0.01' },
  { id: 'referenceCount', step: '1' },
  { id: 'standardConcentration', step: '0.1' },
]

function NmrSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<NmrChoices, NmrFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('nmr.groups.spectrum')}>
        <ChoiceButtons
          accent="fuchsia"
          label={t('nmr.nucleus')}
          options={NUCLEI}
          value={choices.nucleus}
          text={(option) => t(`nmr.nucleusOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, nucleus: option })}
        />
        <div className="space-y-1">
          <FieldInputs
            tool="nmr"
            fields={[{ id: 'frequency', step: '1' }]}
            values={values}
            onChange={setField}
          />
          <p className={HINT_CLASS}>{t('nmr.hints.frequency')}</p>
        </div>
        <ChoiceButtons
          accent="fuchsia"
          label={t('nmr.unit')}
          options={UNITS}
          value={choices.unit}
          text={(option) => t(`nmr.unitOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, unit: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('nmr.groups.reference')}>
        <RibbonField label={t('nmr.solvent')}>
          <select
            value={choices.solvent}
            onChange={(event) =>
              setChoices({ ...choices, solvent: event.target.value as NmrSolvent })
            }
            className={INPUT_CLASS}
          >
            {NMR_SOLVENTS.map((solvent) => (
              <option key={solvent} value={solvent}>
                {t(`nmr.solventOption.${solvent}`)}
              </option>
            ))}
          </select>
        </RibbonField>
        <div className="space-y-1">
          <ChoiceButtons
            accent="fuchsia"
            label={t('nmr.reference')}
            options={REFERENCES}
            value={choices.reference}
            text={(option) => t(`nmr.referenceOption.${option}`)}
            onChange={(option) => setChoices({ ...choices, reference: option })}
          />
          <p className={HINT_CLASS}>{t('nmr.hints.reference')}</p>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t('nmr.groups.signals')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs tool="nmr" fields={SIGNAL_FIELDS} values={values} onChange={setField} />
          </div>
          <p className={HINT_CLASS}>{t('nmr.hints.signals')}</p>
        </div>
        <ChoiceButtons
          accent="fuchsia"
          label={t('nmr.baseline')}
          options={BASELINES}
          value={choices.baseline}
          text={(option) => t(`nmr.baselineOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, baseline: option })}
        />
      </RibbonGroup>
      <RibbonGroup label={t('nmr.groups.integrals')}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-end gap-3">
            <FieldInputs tool="nmr" fields={INTEGRAL_FIELDS} values={values} onChange={setField} />
          </div>
          <p className={HINT_CLASS}>{t('nmr.hints.integrals')}</p>
        </div>
      </RibbonGroup>
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<NmrResult, null>) {
  return <NmrResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// Nuclear magnetic resonance: referencing, signals with their multiplets and integrals, and the
// data line as journals report it.
const NMR: SpectrumTool<NmrColumns, NmrChoices, NmrFieldId, NmrOptions, NmrResult, null> = {
  id: 'nmr',
  label: 'NMR',
  accent: 'fuchsia',
  xColumn: 'shift',
  text: {
    xColumn: 'nmr.shiftColumn',
    intensityColumn: 'nmr.intensityColumn',
    problems: 'nmr.problems',
    empty: 'nmr.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessNmrColumns,
  // ppm or Hz, and 1H or 13C, from the column name or the range of the shifts.
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    unit: guessNmrUnit(dataset, columns),
    nucleus: guessNmrNucleus(dataset, columns, choices.nucleus),
  }),
  // A JCAMP-DX file gives the spectrometer's frequency.
  guessValues: (_dataset, columns, values) => {
    const frequency = guessNmrFrequency(columns)
    return frequency === null ? values : { ...values, frequency }
  },
  checkData: checkNmrData,
  restoreSettings: restoreNmrSettings,
  settings: nmrSettings,
  restoreResult: restoreNmrResult,
  readOptions: readNmrOptions,
  analyze: analyzeNmr,
  xValues: (result) => result.shift,
  Settings: NmrSettings,
  Results,
}

export function NmrWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={NMR} opened={opened} />
}
