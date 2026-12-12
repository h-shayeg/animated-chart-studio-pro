import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { FtirGroup, FtirResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  buildFtirOption,
  foundGroups,
  ftirPeaksToCsv,
  type FtirOutcome,
  type FtirView,
} from '../chart/ftir'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '26rem'
const VIEWS: FtirView[] = ['original', 'absorbance']

const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-rose-600 aria-pressed:bg-rose-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-900 dark:bg-rose-950/40'
const WARNING_CLASS =
  'rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'

function GroupCard({ result }: { result: FtirResult }) {
  const { t, i18n } = useTranslation()
  const found = foundGroups(result)
  const name = (group: FtirGroup) => (i18n.language === 'fa' ? group.name_fa : group.name_en)
  const separator = t('language.listSeparator')
  return (
    <div className={CARD_CLASS}>
      <h3 className="text-sm font-semibold text-slate-600 dark:text-slate-300">
        {t('ftir.groups.title')}
      </h3>
      {found.length === 0 ? (
        <p className="text-sm">{t('ftir.groups.none')}</p>
      ) : (
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {found.map(({ group, peaks }) => (
            <li key={group.id} className="space-y-0.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">{name(group)}</span>
                <span className="text-sm text-slate-600 dark:text-slate-400" dir="ltr">
                  {group.bond}
                </span>
                {group.kind === 'organic' ? null : (
                  <span className="rounded bg-white/70 px-1.5 text-xs text-rose-700 dark:bg-slate-900/60 dark:text-rose-300">
                    {t(`ftir.groups.kind.${group.kind}`)}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 tabular-nums dark:text-slate-400">
                {t('ftir.groups.range', { low: group.low, high: group.high })}
                {' · '}
                {t('ftir.groups.peaks', {
                  list: peaks.map((position) => position.toFixed(0)).join(separator),
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">{t('ftir.groups.note')}</p>
    </div>
  )
}

interface FtirResultsProps {
  outcome: FtirOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function FtirResults({ outcome, csvName, pictureName }: FtirResultsProps) {
  const { t, i18n } = useTranslation()
  const dark = useIsDark()
  const [view, setView] = useState<FtirView>('original')
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      raw: t('ftir.series.raw'),
      smoothed: t('ftir.series.smoothed'),
      baseline: t('ftir.series.baseline'),
      corrected: t('ftir.series.corrected'),
      peaks: t('ftir.series.peaks'),
      xAxis: t('ftir.axis.wavenumber'),
      transmittance: t('ftir.axis.transmittance'),
      absorbance: t('ftir.axis.absorbance'),
    }),
    [t],
  )
  const { result } = outcome
  // From high to low wavenumbers, as the chart reads.
  const peaks = useMemo(
    () => [...result.peaks].sort((a, b) => b.position - a.position),
    [result.peaks],
  )
  const kind = result.y_kind
  const byId = useMemo(() => new Map(result.groups.map((group) => [group.id, group])), [result])
  const name = (group: FtirGroup) => (i18n.language === 'fa' ? group.name_fa : group.name_en)
  const named = (ids: string[]) =>
    ids
      .map((id) => byId.get(id))
      .filter((group): group is FtirGroup => group !== undefined)
      .map(name)
  const fromAir = peaks.some((peak) => byId.get(peak.groups[0] ?? '')?.kind === 'atmosphere')
  const showsTransmittance = kind !== 'absorbance'
  const chartOption = useMemo(
    () => buildFtirOption(result, outcome.raw, view, kind, labels),
    [result, outcome.raw, view, kind, labels],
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

  const columns = ['position', 'group', 'height', 'relative', 'width']
  if (showsTransmittance) columns.push('transmittance')

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/60">
      <GroupCard result={result} />
      {fromAir ? (
        <p role="note" className={WARNING_CLASS}>
          {t('ftir.groups.atmosphere')}
        </p>
      ) : null}
      {result.clipped > 0 ? (
        <p role="note" className={WARNING_CLASS}>
          {t('ftir.clipped', { count: result.clipped })}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm">{t('ftir.view.label')}</span>
        <div role="group" aria-label={t('ftir.view.label')} className="flex gap-2">
          {VIEWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={BUTTON_CLASS}
            >
              {t(`ftir.view.${option}`)}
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
        label={t('ftir.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold">{t('ftir.peaks.title')}</h3>
          {peaks.length > 0 ? (
            <button
              type="button"
              onClick={() => saveCsv(csvName, ftirPeaksToCsv(peaks, result.groups, name))}
              className={BUTTON_CLASS}
            >
              {t('ftir.peaks.download')}
            </button>
          ) : null}
        </div>
        {peaks.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('ftir.peaks.none')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800">
                  {columns.map((column) => (
                    <th key={column} scope="col" className="px-3 py-2 text-start font-medium">
                      {t(`ftir.peaks.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {peaks.map((peak) => {
                  const [first, ...rest] = named(peak.groups)
                  return (
                    <tr
                      key={peak.position}
                      className="border-b border-slate-100 tabular-nums dark:border-slate-800/60"
                    >
                      <td className="px-3 py-2">{peak.position.toFixed(0)}</td>
                      <td className="px-3 py-2">
                        {first ?? '–'}
                        {rest.length > 0 ? (
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {t('ftir.peaks.others', {
                              list: rest.join(t('language.listSeparator')),
                            })}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2">{peak.height.toFixed(3)}</td>
                      <td className="px-3 py-2">{peak.relative_intensity.toFixed(1)}</td>
                      <td className="px-3 py-2">{peak.fwhm.toFixed(0)}</td>
                      {showsTransmittance ? (
                        <td className="px-3 py-2">{peak.transmittance?.toFixed(1) ?? '–'}</td>
                      ) : null}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
