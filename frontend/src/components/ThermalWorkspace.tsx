import { useTranslation } from 'react-i18next'

import {
  analyzeThermal,
  type DscEndo,
  type DscHeatFlowUnit,
  type TemperatureUnit,
  type TgaMassUnit,
  type ThermalMode,
  type ThermalOptions,
  type ThermalResult,
} from '../api'
import {
  MIN_POINTS,
  checkThermalData,
  guessHeatFlowUnit,
  guessMassUnit,
  guessTemperatureUnit,
  guessThermalColumns,
  guessThermalMode,
  type ThermalColumns,
} from '../chart/thermalData'
import {
  readThermalOptions,
  type ThermalChoices,
  type ThermalFieldId,
} from '../chart/thermalOptions'
import { restoreThermalResult, restoreThermalSettings, thermalSettings } from '../projects/restore'
import type { OpenedWork } from '../projects/saved'
import { RibbonGroup } from './Ribbon'
import { ChoiceButtons, FieldInputs, type FieldSpec } from './spectrum/controls'
import {
  SpectrumWorkspace,
  type ResultsProps,
  type SettingsProps,
  type SpectrumTool,
} from './spectrum/SpectrumWorkspace'
import { ThermalResults } from './ThermalResults'

const MODES: ThermalMode[] = ['tga', 'dsc']
const TEMPERATURE_UNITS: TemperatureUnit[] = ['c', 'k']
const MASS_UNITS: TgaMassUnit[] = ['percent', 'mg']
const FLOW_UNITS: DscHeatFlowUnit[] = ['w_g', 'mw_mg', 'mw']
const ENDO_WAYS: DscEndo[] = ['down', 'up']
const HINT_CLASS = 'max-w-56 text-xs text-slate-500 dark:text-slate-400'
const MASS_FIELDS: FieldSpec<ThermalFieldId>[] = [
  { id: 'smoothing', step: '1' },
  { id: 'minStep', step: '0.1' },
]
const FLOW_FIELDS: FieldSpec<ThermalFieldId>[] = [
  { id: 'heatingRate', step: '1' },
  { id: 'sampleMass', step: '0.1' },
]
const TG_FIELDS: FieldSpec<ThermalFieldId>[] = [
  { id: 'tgStart', step: '5' },
  { id: 'tgEnd', step: '5' },
]
const CRYSTAL_FIELDS: FieldSpec<ThermalFieldId>[] = [
  { id: 'referenceEnthalpy', step: '1' },
  { id: 'minEnthalpy', step: '0.1' },
]

function ThermalSettings({
  choices,
  setChoices,
  values,
  setField,
}: SettingsProps<ThermalChoices, ThermalFieldId>) {
  const { t } = useTranslation()
  return (
    <>
      <RibbonGroup label={t('thermal.groups.measurement')}>
        <ChoiceButtons
          accent="amber"
          label={t('thermal.mode')}
          options={MODES}
          value={choices.mode}
          text={(option) => t(`thermal.modeOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, mode: option })}
        />
        <ChoiceButtons
          accent="amber"
          label={t('thermal.temperatureUnit')}
          options={TEMPERATURE_UNITS}
          value={choices.temperatureUnit}
          text={(option) => t(`thermal.temperatureUnitOption.${option}`)}
          onChange={(option) => setChoices({ ...choices, temperatureUnit: option })}
        />
      </RibbonGroup>
      {choices.mode === 'tga' ? (
        <RibbonGroup label={t('thermal.groups.mass')}>
          <ChoiceButtons
            accent="amber"
            label={t('thermal.massUnit')}
            options={MASS_UNITS}
            value={choices.massUnit}
            text={(option) => t(`thermal.massUnitOption.${option}`)}
            onChange={(option) => setChoices({ ...choices, massUnit: option })}
          />
          <FieldInputs tool="thermal" fields={MASS_FIELDS} values={values} onChange={setField} />
          <div className="space-y-1">
            <FieldInputs
              tool="thermal"
              fields={[{ id: 'molarMass', step: '1' }]}
              values={values}
              onChange={setField}
            />
            <p className={HINT_CLASS}>{t('thermal.hints.molarMass')}</p>
          </div>
        </RibbonGroup>
      ) : (
        <>
          <RibbonGroup label={t('thermal.groups.heatFlow')}>
            <ChoiceButtons
              accent="amber"
              label={t('thermal.flowUnit')}
              options={FLOW_UNITS}
              value={choices.flowUnit}
              text={(option) => t(`thermal.flowUnitOption.${option}`)}
              onChange={(option) => setChoices({ ...choices, flowUnit: option })}
            />
            <ChoiceButtons
              accent="amber"
              label={t('thermal.endo')}
              options={ENDO_WAYS}
              value={choices.endo}
              text={(option) => t(`thermal.endoOption.${option}`)}
              onChange={(option) => setChoices({ ...choices, endo: option })}
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-end gap-3">
                <FieldInputs
                  tool="thermal"
                  fields={FLOW_FIELDS}
                  values={values}
                  onChange={setField}
                />
              </div>
              <p className={HINT_CLASS}>{t('thermal.hints.sampleMass')}</p>
            </div>
          </RibbonGroup>
          <RibbonGroup label={t('thermal.groups.transitions')}>
            <div className="space-y-1">
              <div className="flex flex-wrap items-end gap-3">
                <FieldInputs
                  tool="thermal"
                  fields={TG_FIELDS}
                  values={values}
                  onChange={setField}
                />
              </div>
              <p className={HINT_CLASS}>{t('thermal.hints.tg')}</p>
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-end gap-3">
                <FieldInputs
                  tool="thermal"
                  fields={CRYSTAL_FIELDS}
                  values={values}
                  onChange={setField}
                />
              </div>
              <p className={HINT_CLASS}>{t('thermal.hints.reference')}</p>
            </div>
          </RibbonGroup>
        </>
      )}
    </>
  )
}

function Results({ outcome, csvName, pictureName }: ResultsProps<ThermalResult, null>) {
  return <ThermalResults outcome={outcome} csvName={csvName} pictureName={pictureName} />
}

// Thermal analysis: the mass steps of a TGA curve with their DTG, or the peaks, enthalpies and
// glass transition of a DSC curve.
const THERMAL: SpectrumTool<
  ThermalColumns,
  ThermalChoices,
  ThermalFieldId,
  ThermalOptions,
  ThermalResult,
  null
> = {
  id: 'thermal',
  label: 'TGA/DSC',
  accent: 'amber',
  xColumn: 'temperature',
  text: {
    xColumn: 'thermal.temperatureColumn',
    intensityColumn: 'thermal.intensityColumn',
    problems: 'thermal.problems',
    empty: 'thermal.empty',
  },
  minPoints: MIN_POINTS,
  guessColumns: guessThermalColumns,
  // TGA or DSC and the units, from the column names and the size of the mass.
  guessChoices: (dataset, columns, choices) => ({
    ...choices,
    mode: guessThermalMode(columns, choices.mode),
    temperatureUnit: guessTemperatureUnit(columns),
    massUnit: guessMassUnit(dataset, columns),
    flowUnit: guessHeatFlowUnit(columns),
  }),
  checkData: checkThermalData,
  restoreSettings: restoreThermalSettings,
  settings: thermalSettings,
  restoreResult: restoreThermalResult,
  readOptions: readThermalOptions,
  analyze: analyzeThermal,
  xValues: (result) => result.temperature,
  Settings: ThermalSettings,
  Results,
}

export function ThermalWorkspace({ opened = null }: { opened?: OpenedWork | null }) {
  return <SpectrumWorkspace tool={THERMAL} opened={opened} />
}
