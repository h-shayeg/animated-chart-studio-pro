import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { XasResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import { buildXasOption, xasViewToCsv, type XasOutcome, type XasView } from '../chart/xas'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-orange-700 aria-pressed:bg-orange-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-900 dark:bg-orange-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const TERM_CLASS = 'text-sm text-slate-600 dark:text-slate-400'
const VALUE_CLASS = 'text-lg font-semibold tabular-nums'

// One decimal with its sign; a value that rounds to zero has none.
function signed(value: number): string {
  const text = Math.abs(value).toFixed(1)
  if (Number(text) === 0) return text
  return `${value > 0 ? '+' : '−'}${text}`
}

function EdgeCard({ result }: { result: XasResult }) {
  const { t } = useTranslation()
  const [named, ...others] = result.edges
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('xas.edge.title')}</h3>
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className={TERM_CLASS}>{t('xas.edge.e0')}</dt>
          <dd className={VALUE_CLASS} dir="ltr">
            {result.e0.toFixed(1)} eV
          </dd>
          <dd className={NOTE_CLASS}>
            {t(result.e0_found ? 'xas.edge.e0Found' : 'xas.edge.e0Given')}
          </dd>
        </div>
        <div>
          <dt className={TERM_CLASS}>{t('xas.edge.step')}</dt>
          <dd className={VALUE_CLASS}>{result.edge_step.toPrecision(4)}</dd>
        </div>
        <div>
          <dt className={TERM_CLASS}>{t('xas.edge.whiteLine')}</dt>
          <dd className={VALUE_CLASS}>
            {result.white_line_energy !== null && result.white_line_height !== null
              ? t('xas.edge.whiteLineValue', {
                  energy: result.white_line_energy.toFixed(1),
                  height: result.white_line_height.toFixed(2),
                })
              : '—'}
          </dd>
        </div>
      </dl>
      <p className="text-sm">
        {named
          ? t('xas.edge.named', {
              element: named.element,
              edge: named.edge,
              energy: named.energy.toFixed(1),
              shift: signed(named.shift),
            })
          : t('xas.edge.unnamed')}
      </p>
      {others.length > 0 ? (
        <p className={NOTE_CLASS}>
          {t('xas.edge.others', {
            edges: others
              .map((edge) => `${edge.element} ${edge.edge} (${edge.energy.toFixed(1)} eV)`)
              .join(', '),
          })}
        </p>
      ) : null}
      <p className={NOTE_CLASS}>
        {t('xas.edge.normalization', {
          pre1: result.pre1,
          pre2: result.pre2,
          norm1: result.norm1,
          norm2: result.norm2,
          order: result.normalization_order,
        })}
      </p>
      {named ? <p className={NOTE_CLASS}>{t('xas.edge.shiftNote')}</p> : null}
    </div>
  )
}

function ExafsCard({ result }: { result: XasResult }) {
  const { t } = useTranslation()
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('xas.exafs.title')}</h3>
      {!result.exafs ? (
        <p className="text-sm">{t('xas.exafs.none')}</p>
      ) : (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('xas.exafs.range', {
              weight: result.kweight,
              kmin: result.kmin,
              kmax: result.kmax,
              dk: result.dk,
              rbkg: result.rbkg,
            })}
          </p>
          {result.peaks.length === 0 ? (
            <p className="text-sm">{t('xas.exafs.noPeaks')}</p>
          ) : (
            <table className="text-sm">
              <caption className="pb-1 text-start font-medium">{t('xas.exafs.peaks')}</caption>
              <thead>
                <tr className="border-b border-orange-200 dark:border-orange-900">
                  <th scope="col" className="px-3 py-1 text-start font-medium">
                    {t('xas.exafs.r')}
                  </th>
                  <th scope="col" className="px-3 py-1 text-start font-medium">
                    {t('xas.exafs.magnitude')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.peaks.map((peak) => (
                  <tr key={peak.r} className="tabular-nums">
                    <td className="px-3 py-1 font-semibold">{peak.r.toFixed(2)}</td>
                    <td className="px-3 py-1">{peak.magnitude.toPrecision(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className={NOTE_CLASS}>{t('xas.exafs.phaseNote')}</p>
        </>
      )}
    </div>
  )
}

interface XasResultsProps {
  outcome: XasOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function XasResults({ outcome, csvName, pictureName }: XasResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const views: XasView[] = result.exafs ? ['mu', 'normalized', 'k', 'r'] : ['mu', 'normalized']
  const [chosen, setView] = useState<XasView>('normalized')
  const view = views.includes(chosen) ? chosen : 'normalized'
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      mu: t('xas.series.mu'),
      preEdge: t('xas.series.preEdge'),
      postEdge: t('xas.series.postEdge'),
      background: t('xas.series.background'),
      flattened: t('xas.series.flattened'),
      normalized: t('xas.series.normalized'),
      e0: t('xas.series.e0'),
      whiteLine: t('xas.series.whiteLine'),
      chi: (weight: number) => t('xas.series.chi', { weight }),
      window: t('xas.series.window'),
      magnitude: t('xas.series.magnitude'),
      real: t('xas.series.real'),
      peaks: t('xas.series.peaks'),
      energy: t('xas.axisName.energy'),
      absorption: t('xas.axisName.absorption'),
      normalizedAxis: t('xas.axisName.normalized'),
      k: t('xas.axisName.k'),
      chiAxis: (weight: number) => t('xas.axisName.chi', { weight }),
      r: t('xas.axisName.r'),
      chirAxis: (weight: number) => t('xas.axisName.chir', { power: weight + 1 }),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildXasOption(outcome, view, labels), [outcome, view, labels])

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
        <EdgeCard result={result} />
        <ExafsCard result={result} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{t('xas.view.label')}</span>
          <div role="group" aria-label={t('xas.view.label')} className="flex flex-wrap gap-2">
            {views.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={view === option}
                onClick={() => setView(option)}
                className={BUTTON_CLASS}
              >
                {t(`xas.view.${option}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              saveCsv(csvName.replace('-peaks.csv', `-${view}.csv`), xasViewToCsv(result, view))
            }
            className={BUTTON_CLASS}
          >
            {t('xas.download')}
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
        label={t('xas.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
