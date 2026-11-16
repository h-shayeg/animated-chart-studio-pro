import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { CarbonBands, RamanIdentifyResult, RamanMaterialMatch } from '../api'
import type { ECharts } from '../chart/echartsSetup'
import {
  buildRamanOption,
  ramanPeaksToCsv,
  type RamanOutcome,
  type RamanView,
} from '../chart/raman'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const VIEWS: RamanView[] = ['original', 'corrected']

const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-teal-600 aria-pressed:bg-teal-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-900 dark:bg-teal-950/40'
const COLUMNS = ['position', 'material', 'height', 'relative', 'width', 'area']

function downloadCsv(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function describe(material: RamanMaterialMatch): string {
  return `${material.name} (${material.formula})`
}

interface MaterialCardProps {
  identification: RamanIdentifyResult | null
  identifying: boolean
  error: string | null
}

function MaterialCard({ identification, identifying, error }: MaterialCardProps) {
  const { t } = useTranslation()
  let body: ReactNode = null
  if (identifying) {
    body = <p className="text-sm">{t('raman.identify.working')}</p>
  } else if (error) {
    body = <p className="text-sm text-amber-700 dark:text-amber-300">{error}</p>
  } else if (identification && identification.materials.length === 0) {
    body = <p className="text-sm">{t('raman.identify.none')}</p>
  } else if (identification) {
    const { materials, assignments } = identification
    const used = [...new Set(assignments.map((item) => item.material_index))].sort((a, b) => a - b)
    const found = used
      .map((index) => materials[index])
      .filter((material): material is RamanMaterialMatch => material !== undefined)
    const others = materials.filter((_, index) => !used.includes(index))
    body = (
      <>
        <ul className="space-y-1">
          {found.map((material) => (
            <li key={material.name} className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-lg font-semibold">{describe(material)}</span>
              <span className="text-sm font-medium text-teal-700 dark:text-teal-300">
                {t('raman.identify.score', { score: Math.round(material.score * 100) })}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t('raman.identify.matched', { count: assignments.length })}
        </p>
        {others.length > 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('raman.identify.others')}:{' '}
            {others
              .map((material) => `${describe(material)} ${Math.round(material.score * 100)}%`)
              .join(t('language.listSeparator'))}
          </p>
        ) : null}
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('raman.identify.note')}</p>
      </>
    )
  }
  if (body === null) return null
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('raman.identify.title')}
      </h3>
      {body}
    </div>
  )
}

function CarbonCard({ carbon }: { carbon: CarbonBands }) {
  const { t } = useTranslation()
  const rows: [string, string][] = [
    [t('raman.carbon.d'), `${carbon.d_position.toFixed(1)} cm⁻¹`],
    [t('raman.carbon.g'), `${carbon.g_position.toFixed(1)} cm⁻¹`],
  ]
  if (carbon.two_d_position !== null) {
    rows.push([t('raman.carbon.twoD'), `${carbon.two_d_position.toFixed(1)} cm⁻¹`])
  }
  rows.push([t('raman.carbon.idig'), carbon.id_ig.toFixed(2)])
  rows.push([t('raman.carbon.adag'), carbon.ad_ag.toFixed(2)])
  if (carbon.i2d_ig !== null) rows.push([t('raman.carbon.i2dig'), carbon.i2d_ig.toFixed(2)])
  if (carbon.la !== null) {
    rows.push([t('raman.carbon.la'), t('raman.carbon.laValue', { value: carbon.la.toFixed(1) })])
  }
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('raman.carbon.title')}
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
            <dd className="font-semibold tabular-nums" dir="ltr">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-slate-500 dark:text-slate-400">{t('raman.carbon.note')}</p>
    </div>
  )
}

interface RamanResultsProps {
  outcome: RamanOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
  identification: RamanIdentifyResult | null
  identifying: boolean
  identifyError: string | null
}

export function RamanResults({
  outcome,
  csvName,
  pictureName,
  identification,
  identifying,
  identifyError,
}: RamanResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const [view, setView] = useState<RamanView>('original')
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      raw: t('raman.series.raw'),
      smoothed: t('raman.series.smoothed'),
      baseline: t('raman.series.baseline'),
      corrected: t('raman.series.corrected'),
      fit: t('raman.series.fit'),
      peaks: t('raman.series.peaks'),
      xAxis: t('raman.axis.shift'),
      yAxis: t('raman.axis.intensity'),
    }),
    [t],
  )
  const { result } = outcome
  const peaks = result.peaks
  const materials = useMemo(() => {
    const byPeak = new Map<number, string>()
    for (const item of identification?.assignments ?? []) {
      const material = identification?.materials[item.material_index]
      if (material) byPeak.set(item.peak_index, material.formula)
    }
    return peaks.map((_, index) => byPeak.get(index) ?? null)
  }, [identification, peaks])
  const chartOption = useMemo(
    () => buildRamanOption(result, outcome.raw, view, labels),
    [result, outcome.raw, view, labels],
  )
  const measured = peaks.some((peak) => !peak.fitted)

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
      <MaterialCard
        identification={identification}
        identifying={identifying}
        error={identifyError}
      />
      {result.carbon ? <CarbonCard carbon={result.carbon} /> : null}
      {result.spikes > 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {t('raman.spikes', { count: result.spikes })}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">{t('raman.view.label')}</span>
        <div role="group" aria-label={t('raman.view.label')} className="flex gap-2">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={BUTTON_CLASS}
            >
              {t(`raman.view.${option}`)}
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
        label={t('raman.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('raman.peaks.title')}</h3>
          {peaks.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  csvName,
                  ramanPeaksToCsv(
                    peaks,
                    identification
                      ? peaks.map((_, index) => {
                          const item = identification.assignments.find(
                            (assignment) => assignment.peak_index === index,
                          )
                          const material = item
                            ? identification.materials[item.material_index]
                            : undefined
                          return material ? describe(material) : null
                        })
                      : undefined,
                  ),
                )
              }
              className={BUTTON_CLASS}
            >
              {t('raman.peaks.download')}
            </button>
          ) : null}
        </div>
        {peaks.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('raman.peaks.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  {COLUMNS.map((column) => (
                    <th key={column} scope="col" className="px-3 py-2 text-start font-medium">
                      {t(`raman.peaks.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {peaks.map((peak, index) => (
                  <tr
                    key={peak.position}
                    className="border-b border-slate-100 tabular-nums dark:border-slate-800/60"
                  >
                    <td className="px-3 py-2">
                      {peak.position.toFixed(1)}
                      {peak.fitted ? null : (
                        <span className="ms-2 text-xs text-slate-500 dark:text-slate-400">
                          {t('raman.peaks.measured')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2" dir="ltr">
                      {materials[index] ?? '–'}
                    </td>
                    <td className="px-3 py-2">{peak.height.toFixed(1)}</td>
                    <td className="px-3 py-2">{peak.relative_intensity.toFixed(1)}</td>
                    <td className="px-3 py-2">{peak.fwhm.toFixed(1)}</td>
                    <td className="px-3 py-2">{peak.area.toFixed(0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {measured ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('raman.peaks.measuredNote')}
          </p>
        ) : null}
      </div>
    </section>
  )
}
