import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { XpsResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  buildXpsOption,
  elementPosition,
  stateText,
  xpsComponentsToCsv,
  xpsElementsToCsv,
  type XpsOutcome,
} from '../chart/xps'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
// At most this many chemical states are named for one component.
const SHOWN_STATES = 3

const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-sky-600 aria-pressed:bg-sky-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-4 dark:border-sky-900 dark:bg-sky-950/40'
const WARNING_CLASS =
  'space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const CELL_CLASS = 'px-3 py-2'
const HEAD_CLASS = 'px-3 py-2 text-start font-medium'

function signed(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`
}

function ChargeNote({ result }: { result: XpsResult }) {
  const { t } = useTranslation()
  let text = t('xps.chargeNote.none')
  if (result.c1s_position !== null) {
    text = t(`xps.chargeNote.${result.charge_reference === 'manual' ? 'manual' : 'auto'}`, {
      c1s: result.c1s_position.toFixed(2),
      shift: signed(result.shift),
    })
  } else if (result.charge_reference === 'auto') {
    text = t('xps.chargeNote.notFound')
  }
  return <p className="text-sm text-slate-600 dark:text-slate-400">{text}</p>
}

function Survey({ result, csvName }: { result: XpsResult; csvName: string }) {
  const { t } = useTranslation()
  const overlapping = result.elements.filter((element) => element.overlaps.length > 0)
  const unnamed = result.peaks.filter((peak) => peak.label === null)
  return (
    <>
      <div className={CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('xps.survey.title')}</h3>
          {result.elements.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                saveCsv(
                  csvName.replace('-peaks.csv', '-elements.csv'),
                  xpsElementsToCsv(result.elements),
                )
              }
              className={BUTTON_CLASS}
            >
              {t('xps.survey.download')}
            </button>
          ) : null}
        </div>
        <ChargeNote result={result} />
        {result.elements.length === 0 ? (
          <p className="text-sm">{t('xps.survey.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sky-200 dark:border-sky-900">
                  {['element', 'line', 'position', 'percent', 'rsf', 'area'].map((column) => (
                    <th key={column} scope="col" className={HEAD_CLASS}>
                      {t(`xps.survey.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.elements.map((element) => (
                  <tr
                    key={element.symbol}
                    className={`border-b border-sky-100 tabular-nums dark:border-sky-900/50 ${
                      element.found ? '' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <td className={`${CELL_CLASS} font-semibold`}>
                      {element.symbol}
                      {element.found ? null : (
                        <span className="ms-2 text-xs font-normal">{t('xps.survey.asked')}</span>
                      )}
                    </td>
                    <td className={CELL_CLASS} dir="ltr">
                      {element.symbol} {element.main}
                    </td>
                    <td className={CELL_CLASS}>{elementPosition(element).toFixed(1)}</td>
                    <td className={`${CELL_CLASS} font-semibold`}>
                      {element.atomic_percent.toFixed(1)}
                    </td>
                    <td className={CELL_CLASS}>{element.rsf.toFixed(3)}</td>
                    <td className={CELL_CLASS}>
                      {Number(element.area.toPrecision(4)).toLocaleString('en-US')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={NOTE_CLASS}>{t('xps.survey.note', { x: result.ke_exponent })}</p>
      </div>
      {overlapping.length > 0 || unnamed.length > 0 ? (
        <div role="note" className={WARNING_CLASS}>
          {overlapping.map((element) => (
            <p key={element.symbol}>
              {t('xps.survey.overlap', {
                element: element.symbol,
                others: element.overlaps.join(', '),
              })}
            </p>
          ))}
          {unnamed.length > 0 ? (
            <p>
              {t('xps.survey.unassigned', {
                positions: unnamed.map((peak) => peak.position.toFixed(1)).join(', '),
              })}
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

function Region({ result, csvName }: { result: XpsResult; csvName: string }) {
  const { t } = useTranslation()
  const title = result.region
    ? t('xps.region.of', { region: result.region })
    : t('xps.region.unknown')
  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">
          {title} · {t('xps.region.title')}
        </h3>
        {result.bands.length > 0 ? (
          <button
            type="button"
            onClick={() =>
              saveCsv(
                csvName.replace('-peaks.csv', '-components.csv'),
                xpsComponentsToCsv(result.bands),
              )
            }
            className={BUTTON_CLASS}
          >
            {t('xps.region.download')}
          </button>
        ) : null}
      </div>
      <ChargeNote result={result} />
      {result.bands.length === 0 ? (
        <p className="text-sm">{t('xps.region.none')}</p>
      ) : (
        <>
          {result.r_squared !== null ? (
            <p className="text-sm text-slate-600 tabular-nums dark:text-slate-400">
              {t('xps.region.fit', {
                count: result.bands.length,
                m: Math.round(result.lorentzian_percent),
                r2: result.r_squared.toFixed(4),
              })}
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sky-200 dark:border-sky-900">
                  {['position', 'fwhm', 'percent', 'states'].map((column) => (
                    <th key={column} scope="col" className={HEAD_CLASS}>
                      {t(`xps.region.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.bands.map((band) => (
                  <tr
                    key={band.center}
                    className="border-b border-sky-100 align-top tabular-nums dark:border-sky-900/50"
                  >
                    <td className={`${CELL_CLASS} font-semibold`}>{band.center.toFixed(2)}</td>
                    <td className={CELL_CLASS}>{band.fwhm.toFixed(2)}</td>
                    <td className={CELL_CLASS}>{band.area_percent.toFixed(1)}</td>
                    <td className={CELL_CLASS} dir="ltr">
                      {band.states.length === 0 ? (
                        <span className="text-slate-400">{t('xps.region.noState')}</span>
                      ) : (
                        <ul className="space-y-0.5 rtl:text-right">
                          {band.states.slice(0, SHOWN_STATES).map((state, index) => (
                            <li
                              key={`${state.element}-${state.line}-${state.label}`}
                              className={
                                index === 0 ? 'font-medium' : 'text-slate-500 dark:text-slate-400'
                              }
                            >
                              {stateText(state)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className={NOTE_CLASS}>{t('xps.region.note')}</p>
    </div>
  )
}

interface XpsResultsProps {
  outcome: XpsOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function XpsResults({ outcome, csvName, pictureName }: XpsResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      measured: t('xps.series.measured'),
      baseline: t('xps.series.baseline'),
      background: t('xps.series.background'),
      fit: t('xps.series.fit'),
      component: (number: number) => t('xps.series.component', { n: number }),
      peaks: t('xps.series.peaks'),
      unassigned: t('xps.series.unassigned'),
      windows: t('xps.series.windows'),
      bindingEnergy: t('xps.axisName.bindingEnergy'),
      intensity: t('xps.axisName.intensity'),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildXpsOption(outcome, labels), [outcome, labels])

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
      {result.mode === 'survey' ? (
        <Survey result={result} csvName={csvName} />
      ) : (
        <Region result={result} csvName={csvName} />
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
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
        label={t('xps.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
