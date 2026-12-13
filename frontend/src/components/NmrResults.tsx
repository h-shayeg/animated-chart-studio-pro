import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { NmrResult, NmrSignal } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import { buildNmrOption, nmrSignalsToCsv, nmrSpectrumToCsv, type NmrOutcome } from '../chart/nmr'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '28rem'
const SYMBOLS = { '1h': 'H', '13c': 'C', '19f': 'F', '31p': 'P' } as const
// Shifts are shown to this many decimals: 1H multiplets are a few hundredths of a ppm wide.
const DECIMALS = { '1h': 3, '13c': 2, '19f': 2, '31p': 2 } as const
const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-4 dark:border-fuchsia-900 dark:bg-fuchsia-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const CELL_CLASS = 'px-3 py-1'

// A shift with its sign; one that rounds to zero has none.
function signed(value: number, decimals: number): string {
  const text = Math.abs(value).toFixed(decimals)
  if (Number(text) === 0) return text
  return `${value > 0 ? '+' : '−'}${text}`
}

// A shift as text, with a true minus sign: "−0.021".
function shiftText(value: number, decimals: number): string {
  const text = value.toFixed(decimals)
  return text.startsWith('-') ? `−${text.slice(1)}` : text
}

function number(value: number): string {
  return String(Number(value.toFixed(3)))
}

function SummaryCard({ result }: { result: NmrResult }) {
  const { t } = useTranslation()
  const decimals = DECIMALS[result.nucleus]
  const symbol = SYMBOLS[result.nucleus]
  const expected = result.reference_expected
  let referencing = t('nmr.summary.none')
  if (expected !== null) {
    referencing = result.reference_found
      ? t('nmr.summary.referenced', {
          what: t(
            result.reference === 'standard'
              ? 'nmr.summary.standardSignal'
              : 'nmr.summary.solventSignal',
          ),
          expected: expected.toFixed(2),
          offset: signed(result.offset, decimals),
        })
      : t('nmr.summary.notFound', { expected: expected.toFixed(2) })
  }
  let counting = t('nmr.summary.noCount')
  if (result.integral_reference !== null) {
    const values = {
      shift: result.integral_reference.toFixed(decimals - 1),
      count: `${number(result.reference_count)}${symbol}`,
    }
    counting =
      result.auto_count === null
        ? t('nmr.summary.counted', values)
        : t('nmr.summary.countedAuto', values)
  }
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('nmr.summary.title')}</h3>
      <p className="text-sm">
        {t('nmr.summary.measured', {
          nucleus: t(`nmr.nucleusOption.${result.nucleus}`),
          frequency: number(result.frequency),
        })}
        {result.solvent !== 'none'
          ? ` ${t('nmr.summary.solvent', { solvent: t(`nmr.solventOption.${result.solvent}`) })}`
          : ''}
      </p>
      <p className="text-sm">{referencing}</p>
      <p className="text-sm">{counting}</p>
      <p className={NOTE_CLASS}>{t('nmr.summary.noise', { noise: result.noise.toPrecision(3) })}</p>
    </div>
  )
}

function DataLineCard({ result }: { result: NmrResult }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.data_line)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className={CARD_CLASS}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{t('nmr.dataLine.title')}</h3>
        <button type="button" onClick={() => void copy()} className={BUTTON_CLASS}>
          {copied ? t('nmr.dataLine.copied') : t('nmr.dataLine.copy')}
        </button>
      </div>
      <p dir="ltr" className="text-start text-sm leading-relaxed" data-testid="nmr-data-line">
        {result.data_line}
      </p>
      <p className={NOTE_CLASS}>{t('nmr.dataLine.note')}</p>
    </div>
  )
}

function SignalRow({
  signal,
  result,
  withConcentration,
}: {
  signal: NmrSignal
  result: NmrResult
  withConcentration: boolean
}) {
  const { t } = useTranslation()
  const decimals = DECIMALS[result.nucleus]
  const sample = signal.kind === 'sample'
  return (
    <tr className={`tabular-nums ${sample ? '' : 'text-slate-400 dark:text-slate-500'}`}>
      <td className={`${CELL_CLASS} font-semibold`} dir="ltr">
        {shiftText(signal.shift, decimals)}
      </td>
      <td className={CELL_CLASS} dir="ltr">
        {shiftText(signal.end, decimals)} – {shiftText(signal.start, decimals)}
      </td>
      <td className={CELL_CLASS}>{signal.multiplicity}</td>
      <td className={CELL_CLASS} dir="ltr">
        {signal.couplings.length > 0
          ? signal.couplings.map((coupling) => coupling.toFixed(1)).join(', ')
          : '—'}
      </td>
      <td className={CELL_CLASS}>{signal.integral.toPrecision(4)}</td>
      <td className={CELL_CLASS}>{signal.count === null ? '—' : signal.count.toFixed(2)}</td>
      {withConcentration ? (
        <td className={CELL_CLASS}>
          {signal.concentration === null ? '—' : signal.concentration.toPrecision(3)}
        </td>
      ) : null}
      <td className={CELL_CLASS}>{t(`nmr.kind.${signal.kind}`)}</td>
    </tr>
  )
}

function SignalsTable({ result }: { result: NmrResult }) {
  const { t } = useTranslation()
  const withConcentration = result.signals.some((signal) => signal.concentration !== null)
  if (result.signals.length === 0) return <p className="text-sm">{t('nmr.signals.none')}</p>
  const headings = [
    'shift',
    'range',
    'multiplicity',
    'couplings',
    'integral',
    'nuclei',
    ...(withConcentration ? ['concentration'] : []),
    'kind',
  ]
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <caption className="pb-1 text-start font-semibold">{t('nmr.signals.title')}</caption>
        <thead>
          <tr className="border-b border-fuchsia-200 dark:border-fuchsia-900">
            {headings.map((heading) => (
              <th key={heading} scope="col" className={`${CELL_CLASS} text-start font-medium`}>
                {t(`nmr.signals.${heading}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.signals.map((signal) => (
            <SignalRow
              key={`${signal.start}-${signal.end}`}
              signal={signal}
              result={result}
              withConcentration={withConcentration}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface NmrResultsProps {
  outcome: NmrOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function NmrResults({ outcome, csvName, pictureName }: NmrResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      spectrum: t('nmr.series.spectrum'),
      integrals: t('nmr.series.integrals'),
      xAxis: t('nmr.axisName.shift'),
      yAxis: t('nmr.axisName.intensity'),
      kind: (kind: 'solvent' | 'water' | 'standard' | 'satellite') => t(`nmr.chartKind.${kind}`),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildNmrOption(outcome, labels), [outcome, labels])
  const counted = result.nucleus === '1h' || result.nucleus === '19f'
  const withConcentration = result.signals.some((signal) => signal.concentration !== null)

  const savePicture = async () => {
    if (!chart) return
    setPictureError(null)
    try {
      const { exportPicture } = await import('../chart/exportChart')
      const frame = chart.getDom()
      exportPicture(format, {
        option: xrdPictureOption(chartOption, zoomWindowOf(chart)),
        width: frame.clientWidth,
        height: frame.clientHeight,
        title: pictureName,
        dark,
      })
    } catch (error) {
      setPictureError(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="grid gap-4 lg:grid-cols-2">
        <SummaryCard result={result} />
        <DataLineCard result={result} />
      </div>
      <SignalsTable result={result} />
      <div className="space-y-1">
        {counted ? <p className={NOTE_CLASS}>{t('nmr.notes.firstOrder')}</p> : null}
        {withConcentration ? <p className={NOTE_CLASS}>{t('nmr.notes.concentration')}</p> : null}
        {result.nucleus === '13c' ? <p className={NOTE_CLASS}>{t('nmr.notes.carbon')}</p> : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            saveCsv(csvName.replace('-peaks.csv', '-signals.csv'), nmrSignalsToCsv(result))
          }
          className={BUTTON_CLASS}
        >
          {t('nmr.downloadSignals')}
        </button>
        <button
          type="button"
          onClick={() =>
            saveCsv(csvName.replace('-peaks.csv', '-spectrum.csv'), nmrSpectrumToCsv(result))
          }
          className={BUTTON_CLASS}
        >
          {t('nmr.downloadSpectrum')}
        </button>
        <select
          aria-label={t('xrd.picture.format')}
          value={format}
          onChange={(event) => setFormat(event.target.value as XrdPictureFormat)}
          className={SELECT_CLASS}
        >
          {XRD_PICTURE_FORMATS.map((item) => (
            <option key={item} value={item}>
              {t(`studio.formats.${item}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={chart === null}
          onClick={() => void savePicture()}
          className={BUTTON_CLASS}
        >
          {t('xrd.picture.save')}
        </button>
      </div>
      {pictureError ? (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {t('xrd.picture.failed')} {pictureError}
        </p>
      ) : null}
      <XrdChart
        option={chartOption}
        label={t('nmr.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
