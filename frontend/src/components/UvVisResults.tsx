import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { UvVisResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  buildUvVisOption,
  formatConcentration,
  taucToCsv,
  uvvisPeaksToCsv,
  type UvVisOutcome,
  type UvVisView,
} from '../chart/uvvis'
import { isReflectance } from '../chart/uvvisOptions'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const VIEWS: UvVisView[] = ['measured', 'spectrum', 'tauc']

const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-violet-600 aria-pressed:bg-violet-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-violet-200 bg-violet-50/70 p-4 dark:border-violet-900 dark:bg-violet-950/40'
const WARNING_CLASS =
  'rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'

function BandGapCard({ result }: { result: UvVisResult }) {
  const { t } = useTranslation()
  const { fit, baseline, transition } = result.tauc
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('uvvis.gap.title')}
        <span className="font-normal"> · {t(`uvvis.gap.kind.${transition}`)}</span>
      </h3>
      {fit ? (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-2xl font-semibold tabular-nums" dir="ltr">
              E<sub>g</sub> = {fit.band_gap.toFixed(2)} eV
            </span>
            <span className="text-sm text-slate-600 dark:text-slate-400">
              {t('uvvis.gap.edge', { wavelength: fit.edge_wavelength.toFixed(0) })}
            </span>
          </p>
          <p className="text-sm text-slate-600 tabular-nums dark:text-slate-400">
            {t('uvvis.gap.range', {
              points: fit.points,
              low: fit.low.toFixed(2),
              high: fit.high.toFixed(2),
              r2: fit.r_squared.toFixed(4),
            })}{' '}
            ({fit.automatic ? t('uvvis.gap.automatic') : t('uvvis.gap.chosen')})
          </p>
          {baseline ? (
            <div className="space-y-1">
              <p className="font-semibold tabular-nums">
                {t('uvvis.gap.corrected', { gap: baseline.band_gap.toFixed(2) })}
              </p>
              <p className={NOTE_CLASS}>{t('uvvis.gap.correctedNote')}</p>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-sm">{t('uvvis.gap.none')}</p>
      )}
      <p className={NOTE_CLASS}>{t('uvvis.gap.note')}</p>
      {result.quantity === 'kubelka_munk' ? (
        <p className={NOTE_CLASS}>{t('uvvis.gap.reflectance')}</p>
      ) : null}
    </div>
  )
}

function BeerLambertCard({ result }: { result: UvVisResult }) {
  const { t } = useTranslation()
  const beer = result.beer_lambert
  if (!beer) return null
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('uvvis.beer.title')}
      </h3>
      <p dir="ltr" className="text-xl font-semibold tabular-nums rtl:text-right">
        {t('uvvis.beer.value', { value: formatConcentration(beer.concentration) })}
      </p>
      {/* A formula, read from left to right in both languages. */}
      <p
        dir="ltr"
        className="text-sm text-slate-600 tabular-nums rtl:text-right dark:text-slate-400"
      >
        {t('uvvis.beer.detail', {
          absorbance: beer.absorbance.toFixed(3),
          wavelength: beer.wavelength.toFixed(0),
          epsilon: beer.epsilon,
          length: beer.path_length,
        })}
      </p>
      <p className={NOTE_CLASS}>{t('uvvis.beer.note')}</p>
    </div>
  )
}

interface UvVisResultsProps {
  outcome: UvVisOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function UvVisResults({ outcome, csvName, pictureName }: UvVisResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  // A reflectance is measured for its band gap, a solution for its peaks.
  const [view, setView] = useState<UvVisView>(isReflectance(result.y_kind) ? 'tauc' : 'spectrum')
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const { quantity, peaks } = result
  const labels = useMemo(
    () => ({
      raw: t('uvvis.series.raw'),
      smoothed: t('uvvis.series.smoothed'),
      peaks: t('uvvis.series.peaks'),
      fit: t('uvvis.series.fit'),
      baseline: t('uvvis.series.baseline'),
      bandGap: t('uvvis.series.bandGap'),
      wavelength: t('uvvis.axis.wavelength'),
      energy: t('uvvis.axis.energy'),
      measured: t(`uvvis.axis.measured.${result.y_kind}`),
      spectrum: t(`uvvis.axis.${quantity}`),
      tauc: t(`uvvis.axis.tauc.${quantity}.${result.tauc.transition}`),
    }),
    [t, result.y_kind, quantity, result.tauc.transition],
  )
  const chartOption = useMemo(
    () => buildUvVisOption(outcome, view, labels),
    [outcome, view, labels],
  )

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

  const columns = ['position', 'energy', quantity, 'relative', 'width']

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="grid gap-4 lg:grid-cols-2">
        <BandGapCard result={result} />
        <BeerLambertCard result={result} />
      </div>
      {result.clipped > 0 ? (
        <p role="note" className={WARNING_CLASS}>
          {t('uvvis.clipped', { count: result.clipped })}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">{t('uvvis.view.label')}</span>
        <div role="group" aria-label={t('uvvis.view.label')} className="flex gap-2">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={BUTTON_CLASS}
            >
              {t(`uvvis.view.${option}`)}
            </button>
          ))}
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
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
        label={t('uvvis.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('uvvis.peaks.title')}</h3>
          <div className="flex flex-wrap gap-2">
            {peaks.length > 0 ? (
              <button
                type="button"
                onClick={() => saveCsv(csvName, uvvisPeaksToCsv(peaks, quantity))}
                className={BUTTON_CLASS}
              >
                {t('uvvis.peaks.download')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => saveCsv(`${pictureName}-tauc.csv`, taucToCsv(result.tauc))}
              className={BUTTON_CLASS}
            >
              {t('uvvis.peaks.downloadTauc')}
            </button>
          </div>
        </div>
        {peaks.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('uvvis.peaks.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  {columns.map((column) => (
                    <th key={column} scope="col" className="px-3 py-2 text-start font-medium">
                      {t(`uvvis.peaks.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {peaks.map((peak) => (
                  <tr
                    key={peak.position}
                    className="border-b border-slate-100 tabular-nums dark:border-slate-800/60"
                  >
                    <td className="px-3 py-2">{peak.position.toFixed(1)}</td>
                    <td className="px-3 py-2">{peak.energy.toFixed(2)}</td>
                    <td className="px-3 py-2">{peak.height.toFixed(3)}</td>
                    <td className="px-3 py-2">{peak.relative_intensity.toFixed(1)}</td>
                    <td className="px-3 py-2">{peak.fwhm.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
