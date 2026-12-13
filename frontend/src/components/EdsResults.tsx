import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { EdsResult } from '../api'
import { saveCsv } from '../chart/download'
import { buildEdsOption, edsElementsToCsv, elementColor, type EdsOutcome } from '../chart/eds'
import type { ECharts } from '../chart/echartsSetup'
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
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 dark:border-slate-700'
const SELECT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
const CARD_CLASS =
  'space-y-2 rounded-xl border border-cyan-200 bg-cyan-50/70 p-4 dark:border-cyan-900 dark:bg-cyan-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const CELL_CLASS = 'px-3 py-2'
const HEAD_CLASS = 'px-3 py-2 text-start font-medium'
const COLUMNS = ['element', 'line', 'energy', 'weight', 'atomic', 'error', 'counts'] as const

function signed(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`
}

function Composition({ result, csvName }: { result: EdsResult; csvName: string }) {
  const { t } = useTranslation()
  const unnamed = result.peaks.filter((peak) => peak.label === null && !peak.artifact)
  const artifacts = result.peaks.some((peak) => peak.artifact)
  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{t('eds.composition.title')}</h3>
        {result.elements.length > 0 ? (
          <button
            type="button"
            onClick={() =>
              saveCsv(
                csvName.replace('-peaks.csv', '-composition.csv'),
                edsElementsToCsv(result.elements),
              )
            }
            className={BUTTON_CLASS}
          >
            {t('eds.composition.download')}
          </button>
        ) : null}
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {result.calibrated
          ? t('eds.composition.calibration', {
              offset: signed(result.energy_offset),
              gain: result.energy_gain.toFixed(4),
              resolution: result.resolution.toFixed(0),
            })
          : t('eds.composition.kept', { resolution: result.resolution.toFixed(0) })}
        {result.r_squared !== null
          ? ` ${t('eds.composition.fit', { r2: result.r_squared.toFixed(4) })}`
          : null}
      </p>
      {result.elements.length === 0 ? (
        <p className="text-sm">{t('eds.composition.none')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-cyan-200 dark:border-cyan-900">
                {COLUMNS.map((column) => (
                  <th key={column} scope="col" className={HEAD_CLASS}>
                    {t(`eds.composition.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.elements.map((element, index) => (
                <tr
                  key={element.symbol}
                  className={`border-b border-cyan-100 tabular-nums dark:border-cyan-900/50 ${
                    element.found && element.detected ? '' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <td className={`${CELL_CLASS} font-semibold`}>
                    <span
                      aria-hidden="true"
                      className="me-2 inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: elementColor(index) }}
                    />
                    {element.symbol}
                    {element.found ? null : (
                      <span className="ms-2 text-xs font-normal">{t('eds.composition.asked')}</span>
                    )}
                    {element.detected ? null : (
                      <span className="ms-2 text-xs font-normal">
                        {t('eds.composition.undetected')}
                      </span>
                    )}
                  </td>
                  <td className={CELL_CLASS} dir="ltr">
                    {element.symbol} {element.line}
                  </td>
                  <td className={CELL_CLASS}>{element.energy.toFixed(3)}</td>
                  <td className={`${CELL_CLASS} font-semibold`}>
                    {element.weight_percent.toFixed(1)}
                  </td>
                  <td className={`${CELL_CLASS} font-semibold`}>
                    {element.atomic_percent.toFixed(1)}
                  </td>
                  <td className={CELL_CLASS}>{element.atomic_error.toFixed(2)}</td>
                  <td className={CELL_CLASS}>
                    {Math.round(element.counts).toLocaleString('en-US')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {unnamed.length > 0 ? (
        <p
          role="note"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
        >
          {t('eds.composition.unassigned', {
            positions: unnamed.map((peak) => peak.energy.toFixed(2)).join(', '),
          })}
        </p>
      ) : null}
      {artifacts ? <p className={NOTE_CLASS}>{t('eds.composition.artifacts')}</p> : null}
      <p className={NOTE_CLASS}>
        {t('eds.composition.note', { angle: result.takeoff_angle, beam: result.beam_energy })}
      </p>
    </div>
  )
}

interface EdsResultsProps {
  outcome: EdsOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function EdsResults({ outcome, csvName, pictureName }: EdsResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      measured: t('eds.series.measured'),
      background: t('eds.series.background'),
      fit: t('eds.series.fit'),
      peaks: t('eds.series.peaks'),
      artifacts: t('eds.series.artifacts'),
      unassigned: t('eds.series.unassigned'),
      energy: t('eds.axisName.energy'),
      counts: t('eds.axisName.counts'),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildEdsOption(outcome, labels), [outcome, labels])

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
      <Composition result={outcome.result} csvName={csvName} />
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
        label={t('eds.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
