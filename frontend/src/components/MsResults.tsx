import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { MsAdduct, MsResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  adductLabel,
  buildMsOption,
  msPatternToCsv,
  msPeaksToCsv,
  mzDecimals,
  type MsOutcome,
} from '../chart/ms'
import {
  XRD_PICTURE_FORMATS,
  xrdPictureOption,
  zoomWindowOf,
  type XrdPictureFormat,
} from '../chart/xrdExport'
import { useIsDark } from '../useIsDark'
import { XrdChart } from './XrdChart'

const CHART_HEIGHT = '28rem'
// Unit-mass data: no isotope clusters at a tolerance this wide (Da), as the backend says.
const UNIT_RESOLUTION = 0.05
const BUTTON_CLASS =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900 dark:bg-blue-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const CELL_CLASS = 'px-3 py-1'
const HEAD_CLASS = `${CELL_CLASS} text-start font-medium`
const ROW_CLASS = 'border-b border-blue-200 dark:border-blue-900'

// An error with its sign: "+1.5", "−0.3".
function signed(value: number): string {
  const text = Math.abs(value).toFixed(1)
  if (Number(text) === 0) return text
  return `${value > 0 ? '+' : '−'}${text}`
}

function percent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)} %`
}

function SummaryCard({ result }: { result: MsResult }) {
  const { t } = useTranslation()
  const decimals = mzDecimals(result)
  const base = result.peaks.find((peak) => peak.mz === result.base_mz)
  const unitData = result.tolerance_unit === 'da' && result.tolerance > UNIT_RESOLUTION
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('ms.summary.title')}</h3>
      <p className="text-sm">
        {t(`ms.summary.mode.${result.mode}`)}, {t(`ms.summary.polarity.${result.polarity}`)}
      </p>
      <p className="text-sm">{t('ms.summary.base', { mz: result.base_mz.toFixed(decimals) })}</p>
      {base?.resolution ? (
        <p className="text-sm">
          {t('ms.summary.resolution', {
            resolution: Math.round(base.resolution).toLocaleString('en'),
          })}
        </p>
      ) : null}
      <p className="text-sm">
        {t('ms.summary.peaks', {
          shown: result.peaks.length,
          found: result.found,
          share: result.min_intensity,
        })}
      </p>
      {unitData ? <p className={NOTE_CLASS}>{t('ms.summary.unitData')}</p> : null}
    </div>
  )
}

function FormulaCard({
  result,
  chosen,
  choose,
}: {
  result: MsResult
  chosen: number | null
  choose: (index: number) => void
}) {
  const { t } = useTranslation()
  const formula = result.formula
  if (formula === null) return null
  const decimals = mzDecimals(result)
  return (
    <div className={`${CARD_CLASS} lg:col-span-2`}>
      <h3 className="font-semibold">
        {t('ms.formula.title')}: <span dir="ltr">{formula.formula}</span>
      </h3>
      <p className="text-sm">
        {t('ms.formula.masses', {
          mono: formula.monoisotopic_mass.toFixed(4),
          average: formula.average_mass.toFixed(2),
        })}
      </p>
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead>
            <tr className={ROW_CLASS}>
              {['adduct', 'mz', 'error', 'score', 'found'].map((heading) => (
                <th key={heading} scope="col" className={HEAD_CLASS}>
                  {t(`ms.formula.${heading}`)}
                </th>
              ))}
              <th scope="col" className={HEAD_CLASS} />
            </tr>
          </thead>
          <tbody>
            {formula.adducts.map((adduct, index) => (
              <tr
                key={adduct.name}
                className={`tabular-nums ${adduct.found ? '' : 'text-slate-400 dark:text-slate-500'}`}
              >
                <td className={`${CELL_CLASS} font-semibold`} dir="ltr">
                  {adductLabel(adduct.name)}
                  {index === formula.best ? (
                    <span className="ms-2 text-xs font-normal text-blue-700 dark:text-blue-300">
                      {t('ms.formula.best')}
                    </span>
                  ) : null}
                </td>
                <td className={CELL_CLASS}>{adduct.mz.toFixed(decimals)}</td>
                <td className={CELL_CLASS} dir="ltr">
                  {adduct.error_ppm === null ? '—' : signed(adduct.error_ppm)}
                </td>
                <td className={CELL_CLASS}>{percent(adduct.score)}</td>
                <td className={CELL_CLASS}>
                  {t(adduct.found ? 'ms.formula.yes' : 'ms.formula.no')}
                </td>
                <td className={CELL_CLASS}>
                  {adduct.found ? (
                    <button
                      type="button"
                      aria-pressed={chosen === index}
                      aria-label={`${t('ms.formula.show')} ${adductLabel(adduct.name)}`}
                      onClick={() => choose(index)}
                      className={`${BUTTON_CLASS} py-0.5 aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white`}
                    >
                      {t('ms.formula.show')}
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {formula.best === null ? <p className="text-sm">{t('ms.formula.none')}</p> : null}
      <p className={NOTE_CLASS}>{t('ms.formula.note')}</p>
      <p className={NOTE_CLASS}>{t('ms.notes.fine')}</p>
    </div>
  )
}

function PatternTable({ adduct, decimals }: { adduct: MsAdduct; decimals: number }) {
  const { t } = useTranslation()
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <caption className="pb-1 text-start font-semibold">
          {t('ms.pattern.title', { adduct: adductLabel(adduct.name) })}
        </caption>
        <thead>
          <tr className={ROW_CLASS}>
            {['expected', 'relative', 'observed', 'seen', 'error'].map((heading) => (
              <th key={heading} scope="col" className={HEAD_CLASS}>
                {t(`ms.pattern.${heading}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {adduct.pattern.map((row) => (
            <tr key={row.mz} className="tabular-nums">
              <td className={CELL_CLASS}>{row.mz.toFixed(decimals)}</td>
              <td className={CELL_CLASS}>{(row.relative * 100).toFixed(1)}</td>
              <td className={CELL_CLASS}>
                {row.observed_mz === null ? '—' : row.observed_mz.toFixed(decimals)}
              </td>
              <td className={CELL_CLASS}>
                {row.observed_relative === null ? '—' : (row.observed_relative * 100).toFixed(1)}
              </td>
              <td className={CELL_CLASS} dir="ltr">
                {row.error_ppm === null ? '—' : signed(row.error_ppm)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function NeutralCard({ result }: { result: MsResult }) {
  const { t } = useTranslation()
  const decimals = mzDecimals(result)
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('ms.neutral.title')}</h3>
      {result.neutral_masses.length === 0 ? (
        <p className="text-sm">{t('ms.neutral.none')}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {result.neutral_masses.map((neutral) => (
            <li key={neutral.mass}>
              <span className="font-semibold">
                {t('ms.neutral.mass', { mass: neutral.mass.toFixed(decimals) })}
              </span>
              :{' '}
              <span dir="ltr">
                {neutral.ions
                  .map((ion) => `${adductLabel(ion.name)} ${ion.mz.toFixed(decimals)}`)
                  .join(', ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={NOTE_CLASS}>{t('ms.neutral.note')}</p>
    </div>
  )
}

function ClustersCard({ result }: { result: MsResult }) {
  const { t } = useTranslation()
  const decimals = mzDecimals(result)
  return (
    <div className={CARD_CLASS}>
      <h3 className="font-semibold">{t('ms.clusters.title')}</h3>
      {result.clusters.length === 0 ? (
        <p className="text-sm">{t('ms.clusters.none')}</p>
      ) : (
        <table className="text-sm">
          <thead>
            <tr className={ROW_CLASS}>
              {['mz', 'charge', 'peaks', 'halogens'].map((heading) => (
                <th key={heading} scope="col" className={HEAD_CLASS}>
                  {t(`ms.clusters.${heading}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...result.clusters]
              .sort((a, b) => a.mz - b.mz)
              .map((cluster) => (
                <tr key={cluster.mz} className="tabular-nums">
                  <td className={CELL_CLASS}>{cluster.mz.toFixed(decimals)}</td>
                  <td className={CELL_CLASS}>{cluster.charge}</td>
                  <td className={CELL_CLASS}>{cluster.peaks}</td>
                  <td className={CELL_CLASS} dir="ltr">
                    {cluster.halogens ?? '—'}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function PeaksTable({ result }: { result: MsResult }) {
  const { t } = useTranslation()
  const decimals = mzDecimals(result)
  return (
    <div className="max-h-80 overflow-auto">
      <table className="text-sm">
        <caption className="pb-1 text-start font-semibold">{t('ms.peaks.title')}</caption>
        <thead>
          <tr className={ROW_CLASS}>
            {['mz', 'intensity', 'relative', 'resolution', 'charge'].map((heading) => (
              <th key={heading} scope="col" className={HEAD_CLASS}>
                {t(`ms.peaks.${heading}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.peaks.map((peak) => (
            <tr key={peak.mz} className="tabular-nums">
              <td className={CELL_CLASS}>{peak.mz.toFixed(decimals)}</td>
              <td className={CELL_CLASS}>{peak.intensity.toPrecision(4)}</td>
              <td className={CELL_CLASS}>{peak.relative.toFixed(1)}</td>
              <td className={CELL_CLASS}>
                {peak.resolution === null ? '—' : Math.round(peak.resolution).toLocaleString('en')}
              </td>
              <td className={CELL_CLASS}>{peak.charge ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface MsResultsProps {
  outcome: MsOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function MsResults({ outcome, csvName, pictureName }: MsResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  // The adduct drawn on the chart: the best match, until another is chosen for this result.
  const [picked, setPicked] = useState<{ result: MsResult; index: number } | null>(null)
  const chosen = picked?.result === result ? picked.index : (result.formula?.best ?? null)
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const adduct = chosen === null ? null : (result.formula?.adducts[chosen] ?? null)
  const labels = useMemo(
    () => ({
      spectrum: t('ms.series.spectrum'),
      expected: (name: string) => t('ms.series.expected', { adduct: name }),
      xAxis: t('ms.axisName.mz'),
      yAxis: t('ms.axisName.intensity'),
    }),
    [t],
  )
  const chartOption = useMemo(
    () => buildMsOption(outcome, labels, adduct),
    [outcome, labels, adduct],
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

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/60">
      <div className="grid gap-4 lg:grid-cols-2">
        <SummaryCard result={result} />
        <NeutralCard result={result} />
        <FormulaCard
          result={result}
          chosen={chosen}
          choose={(index) => setPicked({ result, index })}
        />
      </div>
      {adduct ? <PatternTable adduct={adduct} decimals={mzDecimals(result)} /> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <ClustersCard result={result} />
        <PeaksTable result={result} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => saveCsv(csvName, msPeaksToCsv(result))}
          className={BUTTON_CLASS}
        >
          {t('ms.downloadPeaks')}
        </button>
        {adduct ? (
          <button
            type="button"
            onClick={() =>
              saveCsv(csvName.replace('-peaks.csv', '-pattern.csv'), msPatternToCsv(adduct))
            }
            className={BUTTON_CLASS}
          >
            {t('ms.downloadPattern')}
          </button>
        ) : null}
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
        label={t('ms.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
