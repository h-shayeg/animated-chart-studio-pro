import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentType,
} from 'react'
import { useTranslation } from 'react-i18next'

import { parseDataset, type Dataset } from '../../api'
import { extractPattern } from '../../chart/xrd'
import { FILE_ACCEPT } from '../../fileTypes'
import type { Json } from '../../projects/api'
import type { OpenedWork, SavedRef } from '../../projects/saved'
import { RibbonField, RibbonGroup, RibbonPanel } from '../Ribbon'
import { SaveWork } from '../SaveWork'
import { ACCENTS, INPUT_CLASS, type Accent } from './styles'

// One workspace serves every spectrum tool (docs/adr/0008-shared-spectrum-engine.md): reading
// the file, choosing its columns, checking the data, running the analysis and the
// identification, saving the work and opening it again. A tool says only what is its own: its
// settings, its texts and colour, how to call its endpoints, and how to show its results.

const ALERT_CLASS =
  'rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200'

// The result of an analysis, with the intensity as it was read from the file.
export interface SpectrumOutcome<R> {
  result: R
  raw: number[]
}

// What a tool's settings are, as the ribbon shows them and as saved work keeps them.
export interface SpectrumState<C, Ch, F extends string> {
  columns: C | null
  // The settings chosen with buttons and boxes.
  choices: Ch
  // The settings typed in number fields, as typed.
  values: Record<F, string>
}

export interface SpectrumSaved<R, I> {
  outcome: SpectrumOutcome<R>
  identification: I | null
}

export interface SettingsProps<Ch, F extends string> {
  choices: Ch
  setChoices: (choices: Ch) => void
  values: Record<F, string>
  setField: (id: F, value: string) => void
}

export interface ResultsProps<R, I> {
  outcome: SpectrumOutcome<R>
  csvName: string
  pictureName: string
  identification: I | null
  identifying: boolean
  identifyError: string | null
}

// Whether a result has peaks to name: a tool that identifies materials does so from its peaks.
function hasPeaks(result: object): boolean {
  return 'peaks' in result && Array.isArray(result.peaks) && result.peaks.length > 0
}

// Everything that makes one tool different from another.
export interface SpectrumTool<
  C extends { intensity: string },
  Ch,
  F extends string,
  O,
  R extends object,
  I,
> {
  // The ribbon tab and the tool of saved work; also in file names: si-xrd-peaks.csv.
  id:
    | 'xrd'
    | 'raman'
    | 'ftir'
    | 'uvvis'
    | 'pl'
    | 'xps'
    | 'eds'
    | 'xas'
    | 'nmr'
    | 'ms'
    | 'thermal'
    | 'tpdr'
  // In the default name of saved work: "si (XRD)".
  label: string
  accent: Accent
  // The column of the x axis, besides `intensity`.
  xColumn: Exclude<keyof C, 'intensity'> & string
  // Keys of the texts that are not `${id}.analyze`, `${id}.failed` ... like the rest.
  text: { xColumn: string; intensityColumn: string; problems: string; empty: string }
  minPoints: number
  guessColumns: (dataset: Dataset) => C | null
  // The choices that suit a newly read file, such as the kind of its intensity; the choices as
  // they are when this is left out.
  guessChoices?: (dataset: Dataset, columns: C, choices: Ch) => Ch
  // Likewise for typed settings, such as a frequency the file gives; left out, they stay.
  guessValues?: (dataset: Dataset, columns: C, values: Record<F, string>) => Record<F, string>
  checkData: (dataset: Dataset, columns: C) => string[]
  restoreSettings: (saved: Json | null, dataset: Dataset | null) => SpectrumState<C, Ch, F>
  settings: (state: SpectrumState<C, Ch, F>, header: boolean) => Json
  restoreResult: (saved: Json | null) => SpectrumSaved<R, I> | null
  // What was typed, as the options of the analysis; null when a field is not a number.
  readOptions: (values: Record<F, string>, choices: Ch) => O | null
  // A tool that names materials in a second step; left out when the analysis itself does.
  readTolerance?: (values: Record<F, string>) => number | null
  analyze: (x: number[], y: number[], options: O) => Promise<R>
  // The x values of a result, for the range the identification looks in.
  xValues: (result: R) => number[]
  identify?: (result: R, options: O, range: [number, number], tolerance: number) => Promise<I>
  // The tool's own ribbon groups, between the data and the analyze button.
  Settings: ComponentType<SettingsProps<Ch, F>>
  Results: ComponentType<ResultsProps<R, I>>
}

interface SpectrumWorkspaceProps<
  C extends { intensity: string },
  Ch,
  F extends string,
  O,
  R extends object,
  I,
> {
  tool: SpectrumTool<C, Ch, F, O, R, I>
  // Saved work to open: its file is read again and its settings and result restored.
  opened?: OpenedWork | null
}

export function SpectrumWorkspace<
  C extends { intensity: string },
  Ch,
  F extends string,
  O,
  R extends object,
  I,
>({ tool, opened = null }: SpectrumWorkspaceProps<C, Ch, F, O, R, I>) {
  const { t } = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const started = useRef(false)
  const [saved, setSaved] = useState<SavedRef | null>(opened?.saved ?? null)
  // Saved work whose file was deleted opens with its saved result only.
  const [fileMissing, setFileMissing] = useState(opened !== null && opened.file === null)
  const [start] = useState(() => ({
    state: tool.restoreSettings(opened?.settings ?? null, null),
    kept: opened && !opened.file ? tool.restoreResult(opened.result) : null,
  }))
  const [file, setFile] = useState<File | null>(null)
  const [header, setHeader] = useState(opened?.header ?? true)
  const [dataset, setDataset] = useState<Dataset | null>(null)
  const [columns, setColumns] = useState<C | null>(null)
  const [reading, setReading] = useState(Boolean(opened?.file))
  const [importError, setImportError] = useState<string | null>(null)
  const [choices, setChoices] = useState<Ch>(start.state.choices)
  const [values, setValues] = useState(start.state.values)
  const [working, setWorking] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<SpectrumOutcome<R> | null>(start.kept?.outcome ?? null)
  const [identification, setIdentification] = useState<I | null>(start.kept?.identification ?? null)
  const [identifying, setIdentifying] = useState(false)
  const [identifyError, setIdentifyError] = useState<string | null>(null)

  const problems = useMemo<string[]>(() => {
    if (!dataset) return []
    if (!columns) return ['columns']
    return tool.checkData(dataset, columns)
  }, [dataset, columns, tool])
  const ready = dataset !== null && columns !== null && problems.length === 0
  const numericColumns = dataset
    ? dataset.columns.filter((column) => column.kind === 'numeric').map((column) => column.name)
    : []
  const setField = (id: F, value: string) => setValues((current) => ({ ...current, [id]: value }))

  const identify = async (result: R, options: O, typed = values) => {
    if (!tool.identify || !tool.readTolerance || !hasPeaks(result)) return
    const tolerance = tool.readTolerance(typed)
    if (tolerance === null) {
      setIdentifyError(t(`${tool.id}.invalidNumber`))
      return
    }
    setIdentifying(true)
    try {
      const xs = tool.xValues(result)
      const range: [number, number] = [xs[0] ?? 0, xs[xs.length - 1] ?? 0]
      setIdentification(await tool.identify(result, options, range, tolerance))
    } catch (caught) {
      setIdentifyError(caught instanceof Error ? caught.message : t(`${tool.id}.identify.failed`))
    } finally {
      setIdentifying(false)
    }
  }

  // The settings come from the ribbon, or from saved work that is being opened.
  const analyze = async (
    source: Dataset,
    chosen: C,
    current: { values: Record<F, string>; choices: Ch } = { values, choices },
  ) => {
    const options = tool.readOptions(current.values, current.choices)
    if (!options) {
      setOutcome(null)
      setAnalysisError(t(`${tool.id}.invalidNumber`))
      return
    }
    const pattern = extractPattern(source, chosen[tool.xColumn] as string, chosen.intensity)
    setWorking(true)
    setAnalysisError(null)
    setIdentification(null)
    setIdentifyError(null)
    try {
      const result = await tool.analyze(pattern.twoTheta, pattern.intensity, options)
      setOutcome({ result, raw: pattern.intensity })
      await identify(result, options, current.values)
    } catch (caught) {
      setOutcome(null)
      setAnalysisError(caught instanceof Error ? caught.message : t(`${tool.id}.failed`))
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
        const state = tool.restoreSettings(restore.settings, parsed)
        const chosenColumns = state.columns ?? tool.guessColumns(parsed)
        setColumns(chosenColumns)
        setChoices(state.choices)
        setValues(state.values)
        const kept = tool.restoreResult(restore.result)
        if (kept) {
          setOutcome(kept.outcome)
          setIdentification(kept.identification)
        } else if (chosenColumns && tool.checkData(parsed, chosenColumns).length === 0) {
          await analyze(parsed, chosenColumns, state)
        }
        return
      }
      const guessed = tool.guessColumns(parsed)
      setColumns(guessed)
      const fitting =
        guessed && tool.guessChoices ? tool.guessChoices(parsed, guessed, choices) : choices
      setChoices(fitting)
      const typed = guessed && tool.guessValues ? tool.guessValues(parsed, guessed, values) : values
      setValues(typed)
      // Data that passes the checks is analysed at once.
      if (guessed && tool.checkData(parsed, guessed).length === 0) {
        await analyze(parsed, guessed, { values: typed, choices: fitting })
      }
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

  const chooseColumn = (key: keyof C, name: string) => {
    if (!columns) return
    setColumns({ ...columns, [key]: name })
    setOutcome(null)
  }

  const accent = ACCENTS[tool.accent]
  const stem = (file?.name ?? tool.id).replace(/\.[^.]+$/, '')
  const columnChoices: [keyof C & string, string][] = [
    [tool.xColumn, tool.text.xColumn],
    ['intensity', tool.text.intensityColumn],
  ]
  const { Settings, Results } = tool

  return (
    <div className="space-y-5">
      <RibbonPanel tab={tool.id}>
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
              className={accent.primary}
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
          {dataset && columns
            ? columnChoices.map(([key, label]) => (
                <RibbonField key={key} label={t(label)}>
                  <select
                    value={columns[key] as string}
                    onChange={(event) => chooseColumn(key, event.target.value)}
                    className={INPUT_CLASS}
                  >
                    {numericColumns.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </RibbonField>
              ))
            : null}
        </RibbonGroup>

        <Settings choices={choices} setChoices={setChoices} values={values} setField={setField} />

        <RibbonGroup label={t('spectra.groups.analyze')}>
          <button
            type="button"
            disabled={!ready || working || reading}
            onClick={() => {
              if (dataset && columns) void analyze(dataset, columns)
            }}
            className={accent.primary}
          >
            {working ? t(`${tool.id}.analyzing`) : t(`${tool.id}.analyze`)}
          </button>
        </RibbonGroup>

        <RibbonGroup label={t('spectra.groups.save')}>
          <SaveWork
            tool={tool.id}
            file={file}
            header={header}
            defaultName={`${stem} (${tool.label})`}
            saved={saved}
            disabled={dataset === null && outcome === null}
            collect={() => ({
              settings: tool.settings({ columns, choices, values }, header),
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
          <p className="font-semibold">{t(`${tool.text.problems}.title`)}</p>
          <ul className="mt-1 list-disc ps-5">
            {problems.map((problem) => (
              <li key={problem}>
                {t(`${tool.text.problems}.${problem}`, { count: tool.minPoints })}
              </li>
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
        <Results
          outcome={outcome}
          csvName={`${stem}-${tool.id}-peaks.csv`}
          pictureName={`${stem}-${tool.id}`}
          identification={identification}
          identifying={identifying}
          identifyError={identifyError}
        />
      ) : null}

      {!dataset && !importError && !fileMissing ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">
          {t(tool.text.empty)}
        </p>
      ) : null}
    </div>
  )
}
