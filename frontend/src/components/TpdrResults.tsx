import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { TpdrResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  TPDR_VIEWS,
  buildTpdrOption,
  componentColor,
  tpdrCurveCsv,
  tpdrPeaksCsv,
  type TpdrOutcome,
  type TpdrView,
} from '../chart/tpdr'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { ACCENTS } from './spectrum/styles'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-purple-200 bg-purple-50/70 p-4 dark:border-purple-900 dark:bg-purple-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const TERM_CLASS = 'text-sm text-slate-600 dark:text-slate-400'
const VALUE_CLASS = 'text-lg font-semibold tabular-nums'
const HEAD_CLASS = 'px-3 py-1 text-start font-medium'
const CELL_CLASS = 'px-3 py-1'

// A number with a few significant digits, without a long tail of zeros.
function significant(value: number, digits = 4): string {
  if (value === 0) return '0'
  const size = Math.floor(Math.log10(Math.abs(value)))
  return value.toFixed(Math.max(0, digits - 1 - size))
}

function Summary({ result }: { result: TpdrResult }) {
  const { t } = useTranslation()
  const gas = result.mode === 'tpr' ? 'tpdr.summary.amountTpr' : 'tpdr.summary.amountTpd'
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('tpdr.summary.title')}</h3>
      <dl className="space-y-3">
        <div>
          <dt className={TERM_CLASS}>{t('tpdr.summary.range')}</dt>
          <dd className="font-semibold tabular-nums" dir="ltr">
            {t('tpdr.summary.rangeValue', {
              start: result.range_start.toFixed(0),
              end: result.range_end.toFixed(0),
            })}
          </dd>
        </div>
        <div>
          <dt className={TERM_CLASS}>{t('tpdr.summary.area')}</dt>
          <dd className={VALUE_CLASS} dir="ltr">
            {t('tpdr.summary.areaValue', { value: significant(result.total_area_time) })}
          </dd>
        </div>
        <div>
          <dt className={TERM_CLASS}>{t(gas)}</dt>
          {result.total_amount !== null ? (
            <>
              <dd className={VALUE_CLASS} dir="ltr">
                {significant(result.total_amount)} µmol
              </dd>
              {result.total_per_gram !== null ? (
                <dd className={NOTE_CLASS} dir="ltr">
                  {t('tpdr.summary.perGram', {
                    value: significant(result.total_per_gram),
                    mmol: significant(result.total_per_gram / 1000, 3),
                  })}
                </dd>
              ) : null}
            </>
          ) : (
            <dd className="text-sm">{t('tpdr.summary.noAmount')}</dd>
          )}
        </div>
        <div>
          <dt className={TERM_CLASS}>{t('tpdr.summary.fit')}</dt>
          <dd className="font-semibold tabular-nums" dir="ltr">
            {result.r_squared !== null
              ? t('tpdr.summary.fitValue', { value: result.r_squared.toFixed(4) })
              : t('tpdr.summary.noFit')}
          </dd>
        </div>
      </dl>
    </div>
  )
}

function Components({ result }: { result: TpdrResult }) {
  const { t } = useTranslation()
  const amounts = result.calibration !== null
  const perGram = amounts && result.sample_mass !== null
  const tpd = result.mode === 'tpd'
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('tpdr.peaks.title')}</h3>
      {result.peaks.length === 0 ? (
        <p className="text-sm">{t('tpdr.peaks.none')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr className="border-b border-purple-200 dark:border-purple-900">
                <th scope="col" className={HEAD_CLASS}>
                  {t('tpdr.peaks.component')}
                </th>
                <th scope="col" className={HEAD_CLASS}>
                  {t('tpdr.peaks.top')}
                </th>
                <th scope="col" className={HEAD_CLASS}>
                  {t('tpdr.peaks.fwhm')}
                </th>
                <th scope="col" className={HEAD_CLASS}>
                  {t('tpdr.peaks.area')}
                </th>
                <th scope="col" className={HEAD_CLASS}>
                  {t('tpdr.peaks.share')}
                </th>
                {amounts ? (
                  <th scope="col" className={HEAD_CLASS}>
                    {t('tpdr.peaks.amount')}
                  </th>
                ) : null}
                {perGram ? (
                  <th scope="col" className={HEAD_CLASS}>
                    {t('tpdr.peaks.perGram')}
                  </th>
                ) : null}
                {tpd ? (
                  <th scope="col" className={HEAD_CLASS}>
                    {t('tpdr.peaks.energy')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {result.peaks.map((peak, index) => (
                <tr key={peak.position} className="tabular-nums">
                  <td className={CELL_CLASS}>
                    <span
                      aria-hidden="true"
                      className="me-2 inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: componentColor(index) }}
                    />
                    {index + 1}
                  </td>
                  <td className={`${CELL_CLASS} font-semibold`}>{peak.position.toFixed(1)}</td>
                  <td className={CELL_CLASS}>{peak.fwhm.toFixed(1)}</td>
                  <td className={CELL_CLASS}>{significant(peak.area_time)}</td>
                  <td className={CELL_CLASS}>{peak.share.toFixed(1)}</td>
                  {amounts ? (
                    <td className={CELL_CLASS}>
                      {peak.amount !== null ? significant(peak.amount) : '—'}
                    </td>
                  ) : null}
                  {perGram ? (
                    <td className={CELL_CLASS}>
                      {peak.amount_per_gram !== null ? significant(peak.amount_per_gram) : '—'}
                    </td>
                  ) : null}
                  {tpd ? (
                    <td className={CELL_CLASS}>
                      {peak.activation_energy !== null ? peak.activation_energy.toFixed(1) : '—'}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={NOTE_CLASS}>
        {t('tpdr.peaks.method', {
          shape: t(`tpdr.peaks.shapeName.${result.shape}`),
          rate: result.heating_rate,
        })}
      </p>
      {result.peaks.length > 1 ? <p className={NOTE_CLASS}>{t('tpdr.peaks.overlap')}</p> : null}
      {tpd && result.peaks.length > 0 ? (
        <p className={NOTE_CLASS}>
          {t('tpdr.peaks.redhead', { prefactor: result.prefactor.toExponential(0) })}
        </p>
      ) : null}
    </div>
  )
}

interface TpdrResultsProps {
  outcome: TpdrOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function TpdrResults({ outcome, csvName, pictureName }: TpdrResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const [view, setView] = useState<TpdrView>('fit')
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      corrected: t('tpdr.series.corrected'),
      fit: t('tpdr.series.fit'),
      component: (index: number) => t('tpdr.series.component', { index }),
      peaks: t('tpdr.series.peaks'),
      signal: t('tpdr.series.signal'),
      baseline: t('tpdr.series.baseline'),
      range: t('tpdr.series.range'),
      temperature: t('tpdr.axisName.temperature'),
      signalAxis: t('tpdr.axisName.signal'),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildTpdrOption(outcome, view, labels), [outcome, view, labels])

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
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Summary result={result} />
        <Components result={result} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{t('tpdr.view.label')}</span>
          <div role="group" aria-label={t('tpdr.view.label')} className="flex flex-wrap gap-2">
            {TPDR_VIEWS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={view === option}
                onClick={() => setView(option)}
                className={ACCENTS.purple.choice}
              >
                {t(`tpdr.view.${option}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              saveCsv(csvName.replace('-peaks.csv', `-${view}.csv`), tpdrCurveCsv(result, view))
            }
            className={BUTTON_CLASS}
          >
            {t('tpdr.downloadCurve')}
          </button>
          <button
            type="button"
            disabled={result.peaks.length === 0}
            onClick={() =>
              saveCsv(csvName.replace('-peaks.csv', '-components.csv'), tpdrPeaksCsv(result))
            }
            className={BUTTON_CLASS}
          >
            {t('tpdr.downloadPeaks')}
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
      </div>
      {pictureError ? (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {t('xrd.picture.failed')} {pictureError}
        </p>
      ) : null}
      <XrdChart
        option={chartOption}
        label={t('tpdr.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
