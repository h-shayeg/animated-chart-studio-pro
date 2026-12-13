import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { PlResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import { buildPlOption, mainBand, plBandsToCsv, type PlOutcome, type PlView } from '../chart/pl'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const VIEWS: PlView[] = ['measured', 'fit', 'energy']

const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-emerald-600 aria-pressed:bg-emerald-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/40'
const WARNING_CLASS =
  'space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'

function MainCard({ result }: { result: PlResult }) {
  const { t } = useTranslation()
  const main = mainBand(result.bands)
  const emission = result.bands.filter((band) => band.artifact === null)
  let fitText = t('pl.main.measured')
  if (result.r_squared !== null) {
    fitText = t('pl.main.fit', {
      count: emission.length,
      axis: t(`pl.main.axis.${result.fit_axis}`),
      r2: result.r_squared.toFixed(4),
    })
  } else if (result.band_shape !== 'none' && emission.length > 0) {
    fitText = t('pl.main.failed')
  }
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('pl.main.title')}
      </h3>
      {main ? (
        <>
          <p dir="ltr" className="text-2xl font-semibold tabular-nums rtl:text-right">
            {t('pl.main.value', {
              wavelength: main.position.toFixed(1),
              energy: main.energy.toFixed(3),
            })}
          </p>
          <p className="text-sm text-slate-600 tabular-nums dark:text-slate-400">
            {t('pl.main.width', {
              nm: main.fwhm.toFixed(1),
              mev: (main.fwhm_energy * 1000).toFixed(0),
            })}
          </p>
          <p className="text-sm text-slate-600 tabular-nums dark:text-slate-400">{fitText}</p>
        </>
      ) : (
        <p className="text-sm">{t('pl.main.none')}</p>
      )}
      <p className="text-sm tabular-nums">
        {t('pl.main.integrated', {
          value: Number(result.integrated.toPrecision(4)).toLocaleString('en-US'),
        })}
      </p>
      <p className={NOTE_CLASS}>{t('pl.main.integratedNote')}</p>
      {result.fit_axis === 'energy' && result.band_shape !== 'none' ? (
        <p className={NOTE_CLASS}>{t('pl.main.note')}</p>
      ) : null}
    </div>
  )
}

interface PlResultsProps {
  outcome: PlOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function PlResults({ outcome, csvName, pictureName }: PlResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const [view, setView] = useState<PlView>(result.fit.length > 0 ? 'energy' : 'fit')
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      raw: t('pl.series.raw'),
      smoothed: t('pl.series.smoothed'),
      baseline: t('pl.series.baseline'),
      corrected: t('pl.series.corrected'),
      fit: t('pl.series.fit'),
      band: (number: number) => t('pl.series.band', { n: number }),
      bands: t('pl.series.bands'),
      light: t('pl.series.light'),
      excluded: t('pl.series.excluded'),
      wavelength: t('pl.axisName.wavelength'),
      energy: t('pl.axisName.energy'),
      intensity: t('pl.axisName.intensity'),
      intensityEnergy: t('pl.axisName.intensityEnergy'),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildPlOption(outcome, view, labels), [outcome, view, labels])
  const light = result.bands.filter((band) => band.artifact !== null)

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
      <MainCard result={result} />
      {light.length > 0 || result.spikes > 0 ? (
        <div role="note" className={WARNING_CLASS}>
          {light.length > 0 ? <p className="font-semibold">{t('pl.light.title')}</p> : null}
          {light.map((band) => (
            <p key={band.position}>
              {t(`pl.light.${band.artifact ?? 'excitation'}`, {
                wavelength: band.position.toFixed(0),
              })}
            </p>
          ))}
          {result.spikes > 0 ? <p>{t('pl.spikes', { count: result.spikes })}</p> : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">{t('pl.view.label')}</span>
        <div role="group" aria-label={t('pl.view.label')} className="flex gap-2">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={BUTTON_CLASS}
            >
              {t(`pl.view.${option}`)}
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
        label={t('pl.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('pl.bands.title')}</h3>
          {result.bands.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                saveCsv(csvName.replace('-peaks.csv', '-bands.csv'), plBandsToCsv(result.bands))
              }
              className={BUTTON_CLASS}
            >
              {t('pl.bands.download')}
            </button>
          ) : null}
        </div>
        {result.bands.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('pl.bands.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  {['position', 'energy', 'fwhm', 'fwhmEnergy', 'height', 'area', 'fitted'].map(
                    (column) => (
                      <th key={column} scope="col" className="px-3 py-2 text-start font-medium">
                        {t(`pl.bands.${column}`)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {result.bands.map((band) => (
                  <tr
                    key={band.position}
                    className={`border-b border-slate-100 tabular-nums dark:border-slate-800/60 ${
                      band.artifact ? 'text-slate-400 dark:text-slate-500' : ''
                    }`}
                  >
                    <td className="px-3 py-2">{band.position.toFixed(1)}</td>
                    <td className="px-3 py-2">{band.energy.toFixed(3)}</td>
                    <td className="px-3 py-2">{band.fwhm.toFixed(1)}</td>
                    <td className="px-3 py-2">{(band.fwhm_energy * 1000).toFixed(0)}</td>
                    <td className="px-3 py-2">{band.height.toFixed(0)}</td>
                    <td className="px-3 py-2">
                      {band.artifact ? t('pl.bands.lightRow') : band.area_percent.toFixed(1)}
                    </td>
                    <td className="px-3 py-2">
                      {band.fitted ? t('pl.bands.yes') : t('pl.bands.no')}
                    </td>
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
