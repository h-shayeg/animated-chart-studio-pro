import { useEffect, useEffectEvent, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'

import {
  analyzeRaman,
  identifyRaman,
  parseDataset,
  type Dataset,
  type RamanIdentifyResult,
  type RamanResult,
} from '../api'
import type { RamanOutcome } from '../chart/raman'
import {
  MIN_POINTS,
  checkRamanData,
  guessRamanColumns,
  type RamanColumns,
  type RamanProblem,
} from '../chart/ramanData'
import {
  readRamanOptions,
  readRamanTolerance,
  type RamanBaseline,
  type RamanChoices,
  type RamanFieldId,
  type RamanShape,
} from '../chart/ramanOptions'
import { extractPattern } from '../chart/xrd'
import { FILE_ACCEPT } from '../fileTypes'
import { ramanSettings, restoreRamanResult, restoreRamanSettings } from '../projects/restore'
import type { OpenedWork, SavedRef } from '../projects/saved'
import { RibbonField, RibbonGroup, RibbonPanel } from './Ribbon'
import { RamanResults } from './RamanResults'
import { SaveWork } from './SaveWork'

interface FieldSpec {
  id: RamanFieldId
  step: string
}

const BASELINE_METHODS: RamanBaseline[] = ['arpls', 'snip', 'none']
const SHAPES: RamanShape[] = ['lorentzian', 'none']
const PEAK_FIELDS: FieldSpec[] = [
  { id: 'prominence', step: '0.5' },
  { id: 'distance', step: '1' },
]
const CALCULATE_FIELDS: FieldSpec[] = [{ id: 'laser', step: '1' }]
const IDENTIFY_FIELDS: FieldSpec[] = [{ id: 'tolerance', step: '1' }]

const INPUT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-teal-600 aria-pressed:bg-teal-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const PRIMARY_CLASS =
  'rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:opacity-60'
const ALERT_CLASS =
  'rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200'

interface FieldInputsProps {
  fields: FieldSpec[]
  values: Record<RamanFieldId, string>
  onChange: (id: RamanFieldId, value: string) => void
}

function FieldInputs({ fields, values, onChange }: FieldInputsProps) {
  const { t } = useTranslation()
  return (
    <>
      {fields.map((field) => (
        <RibbonField key={field.id} label={t(`raman.fields.${field.id}`)}>
          <input
            type="number"
            dir="ltr"
            step={field.step}
            inputMode="decimal"
            value={values[field.id]}
            onChange={(event) => onChange(field.id, event.target.value)}
            className={`${INPUT_CLASS} w-24`}
          />
        </RibbonField>
      ))}
    </>
  )
}

interface ChoiceButtonsProps<T extends string> {
  label: string
  options: T[]
  value: T
  text: (option: T) => string
  onChange: (option: T) => void
}

function ChoiceButtons<T extends string>({
  label,
  options,
  value,
  text,
  onChange,
}: ChoiceButtonsProps<T>) {
  return (
    <div className="flex flex-col gap-1 text-xs">
      <span>{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={BUTTON_CLASS}
          >
            {text(option)}
          </button>
        ))}
      </div>
    </div>
  )
}

interface RamanWorkspaceProps {
  // Saved work to open: its file is read again and its settings and result restored.
  opened?: OpenedWork | null
}

export function RamanWorkspace({ opened = null }: RamanWorkspaceProps) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const started = useRef(false)
  const [saved, setSaved] = useState<SavedRef | null>(opened?.saved ?? null)
  // Saved work whose file was deleted opens with its saved result only.
  const [fileMissing, setFileMissing] = useState(opened !== null && opened.file === null)
  const [start] = useState(() => ({
    state: restoreRamanSettings(opened?.settings ?? null, null),
    kept: opened && !opened.file ? restoreRamanResult(opened.result) : null,
  }))
  const [file, setFile] = useState<File | null>(null)
  const [header, setHeader] = useState(opened?.header ?? true)
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [columns, setColumns] = useState<RamanColumns | null>(null)
  const [reading, setReading] = useState(Boolean(opened?.file))
  const [importError, setImportError] = useState<string | null>(null)
  const [choices, setChoices] = useState<RamanChoices>(start.state.choices)
  const [values, setValues] = useState(start.state.values)
  const [working, setWorking] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<RamanOutcome | null>(start.kept?.outcome ?? null)
  const [identification, setIdentification] = useState<RamanIdentifyResult | null>(
    start.kept?.identification ?? null,
  )
  const [identifying, setIdentifying] = useState(false)
  const [identifyError, setIdentifyError] = useState<string | null>(null)

  const problems = useMemo<RamanProblem[]>(() => {
    if (!dataset) return []
    if (!columns) return ['columns']
    return checkRamanData(dataset, columns)
  }, [dataset, columns])
  const ready = dataset !== null && columns !== null && problems.length === 0
  const numericColumns = dataset
    ? dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name)
    : []
  const setField = (id: RamanFieldId, value: string) =>
    setValues((current) => ({ ...current, [id]: value }))

  const identify = async (result: RamanResult, typed = values) => {
    if (result.peaks.length === 0) return
    const tolerance = readRamanTolerance(typed)
    if (tolerance === null) {
      setIdentifyError(t('raman.invalidNumber'))
      return
    }
    setIdentifying(true)
    try {
      const first = result.shift[0] ?? 0
      const last = result.shift[result.shift.length - 1] ?? 0
      setIdentification(await identifyRaman(result.peaks, [first, last], tolerance))
    } catch (caught) {
      setIdentifyError(caught instanceof Error ? caught.message : t('raman.identify.failed'))
    } finally {
      setIdentifying(false)
    }
  }

  // The settings come from the ribbon, or from saved work that is being opened.
  const analyze = async (
    source: Dataset,
    chosen: RamanColumns,
    current: { values: typeof values; choices: RamanChoices } = { values, choices },
  ) => {
    const options = readRamanOptions(current.values, current.choices)
    if (!options) {
      setOutcome(null)
      setAnalysisError(t('raman.invalidNumber'))
      return
    }
    const pattern = extractPattern(source, chosen.shift, chosen.intensity)
    setWorking(true)
    setAnalysisError(null)
    setIdentification(null)
    setIdentifyError(null)
    try {
      const result = await analyzeRaman(pattern.twoTheta, pattern.intensity, options)
      setOutcome({ result, raw: pattern.intensity })
      await identify(result, current.values)
    } catch (caught) {
      setOutcome(null)
      setAnalysisError(caught instanceof Error ? caught.message : t('raman.failed'))
    } finally {
      setWorking(false)
    }
  }

  const importFile = async (chosen: File, firstRowHeader: boolean, restore?: OpenedWork) => {
    setReading(true)
    setImportError(null)
    setAnalysisError(null)
    setOutcome(null)
    setFile(chosen)
    try {
      const parsed = await parseDataset(chosen, firstRowHeader)
      setDataset(parsed)
      if (restore) {
        const state = restoreRamanSettings(restore.settings, parsed)
        const chosenColumns = state.columns ?? guessRamanColumns(parsed)
        setColumns(chosenColumns)
        setChoices(state.choices)
        setValues(state.values)
        const kept = restoreRamanResult(restore.result)
        if (kept) {
          setOutcome(kept.outcome)
          setIdentification(kept.identification)
        } else if (chosenColumns && checkRamanData(parsed, chosenColumns).length === 0) {
          await analyze(parsed, chosenColumns, state)
        }
        return
      }
      const guessed = guessRamanColumns(parsed)
      setColumns(guessed)
      // Data that passes the checks is analysed at once.
      if (guessed && checkRamanData(parsed, guessed).length === 0) await analyze(parsed, guessed)
    } catch (caught) {
      setDataset(null)
      setColumns(null)
      setImportError(caught instanceof Error ? caught.message : t('spectra.import.failed'))
    } finally {
      setReading(false)
    }
  }

  // The file of saved work is read once, when the workspace first appears.
  const readSavedFile = useEffectEvent(() => {
    if (opened?.file) void importFile(opened.file, opened.header, opened)
  })
  useEffect(() => {
    if (started.current) return
    started.current = true
    readSavedFile()
  }, [])

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    // A new file from the computer is not saved anywhere yet.
    setSaved(null)
    setFileMissing(false)
    void importFile(chosen, header)
  }

  const onHeaderChange = (checked: boolean) => {
    setHeader(checked)
    if (file) void importFile(file, checked)
  }

  const chooseColumn = (key: keyof RamanColumns, name: string) => {
    if (!columns) return
    setColumns({ ...columns, [key]: name })
    setOutcome(null)
  }

  const stem = (file?.name ?? 'raman').replace(/\.[^.]+$/, '')
  const prepareFields: FieldSpec[] = [{ id: 'smoothing', step: '2' }]
  if (choices.baseline === 'arpls') prepareFields.push({ id: 'baselineSmoothness', step: '0.5' })
  if (choices.baseline === 'snip') prepareFields.push({ id: 'baselineWindow', step: '10' })
  if (choices.despike) prepareFields.push({ id: 'despikeThreshold', step: '1' })

  return (
    <div className="space-y-5">
      <RibbonPanel tab="raman">
        <RibbonGroup label={t('spectra.groups.data')}>
          <input
            ref={fileInput}
            type="file"
            accept={FILE_ACCEPT}
            aria-label={t('spectra.import.fileInput')}
            onChange={onPick}
            className="sr-only"
          />
          <div className="flex flex-col gap-1">
            <button
              type="button"
              disabled={reading}
              onClick={() => fileInput.current?.click()}
              className={PRIMARY_CLASS}
            >
              {reading ? t('spectra.import.reading') : t('spectra.import.button')}
            </button>
            <span className="max-w-40 truncate text-xs" title={file?.name}>
              {file ? file.name : t('spectra.import.noFile')}
            </span>
          </div>
          <label className="flex max-w-32 items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={header}
              onChange={(event) => onHeaderChange(event.target.checked)}
            />
            <span>{t('spectra.import.header')}</span>
          </label>
          {dataset && columns ? (
            <>
              <RibbonField label={t('raman.shiftColumn')}>
                <select
                  value={columns.shift}
                  onChange={(event) => chooseColumn('shift', event.target.value)}
                  className={INPUT_CLASS}
                >
                  {numericColumns.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </RibbonField>
              <RibbonField label={t('raman.intensityColumn')}>
                <select
                  value={columns.intensity}
                  onChange={(event) => chooseColumn('intensity', event.target.value)}
                  className={INPUT_CLASS}
                >
                  {numericColumns.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </RibbonField>
            </>
          ) : null}
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.prepare')}>
          <label
            className="flex max-w-36 items-center gap-2 text-xs"
            title={t('raman.despikeHint')}
          >
            <input
              type="checkbox"
              checked={choices.despike}
              onChange={(event) => setChoices({ ...choices, despike: event.target.checked })}
            />
            <span>{t('raman.despike')}</span>
          </label>
          <ChoiceButtons
            label={t('raman.baseline')}
            options={BASELINE_METHODS}
            value={choices.baseline}
            text={(option) => t(`raman.baselineMethod.${option}`)}
            onChange={(option) => setChoices({ ...choices, baseline: option })}
          />
          <FieldInputs fields={prepareFields} values={values} onChange={setField} />
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.peaks')}>
          <FieldInputs fields={PEAK_FIELDS} values={values} onChange={setField} />
          <ChoiceButtons
            label={t('raman.shape')}
            options={SHAPES}
            value={choices.shape}
            text={(option) => t(`raman.shapeMethod.${option}`)}
            onChange={(option) => setChoices({ ...choices, shape: option })}
          />
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.calculate')}>
          <FieldInputs fields={CALCULATE_FIELDS} values={values} onChange={setField} />
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.identify')}>
          <FieldInputs fields={IDENTIFY_FIELDS} values={values} onChange={setField} />
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.analyze')}>
          <button
            type="button"
            disabled={!ready || working || reading}
            onClick={() => {
              if (dataset && columns) void analyze(dataset, columns)
            }}
            className={PRIMARY_CLASS}
          >
            {working ? t('raman.analyzing') : t('raman.analyze')}
          </button>
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.save')}>
          <SaveWork
            tool="raman"
            file={file}
            header={header}
            defaultName={`${stem} (Raman)`}
            saved={saved}
            disabled={dataset === null && outcome === null}
            collect={() => ({
              settings: ramanSettings({ columns, choices, values }, header),
              result: outcome ? { outcome, identification } : null,
            })}
            onSaved={setSaved}
          />
        </RibbonGroup>
      </RibbonPanel>

      {fileMissing ? (
        <p role="status" className={ALERT_CLASS}>
          {t('projects.open.noFile')}
        </p>
      ) : null}

      {importError ? (
        <p role="alert" className={ALERT_CLASS}>
          {importError}
        </p>
      ) : null}

      {problems.length > 0 ? (
        <div role="alert" className={ALERT_CLASS}>
          <p className="font-semibold">{t('raman.problems.title')}</p>
          <ul className="mt-1 list-disc ps-5">
            {problems.map((problem) => (
              <li key={problem}>{t(`raman.problems.${problem}`, { count: MIN_POINTS })}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {analysisError ? (
        <p role="alert" className={ALERT_CLASS}>
          {analysisError}
        </p>
      ) : null}

      {outcome ? (
        <RamanResults
          outcome={outcome}
          csvName={`${stem}-raman-peaks.csv`}
          pictureName={`${stem}-raman`}
          identification={identification}
          identifying={identifying}
          identifyError={identifyError}
        />
      ) : null}

      {!dataset && !importError && !fileMissing ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">
          {t('raman.empty')}
        </p>
      ) : null}
    </div>
  )
}
