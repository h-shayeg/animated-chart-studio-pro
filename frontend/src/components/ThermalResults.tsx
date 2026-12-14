import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { DscResult, TgaResult } from '../api'
import { saveCsv } from '../chart/download'
import type { ECharts } from '../chart/echartsSetup'
import {
  buildThermalOption,
  formatLoss,
  thermalCurveCsv,
  thermalTableCsv,
  type ThermalOutcome,
} from '../chart/thermal'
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
  'space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900 dark:bg-amber-950/40'
const NOTE_CLASS = 'text-xs text-slate-500 dark:text-slate-400'
const TERM_CLASS = 'text-sm text-slate-600 dark:text-slate-400'
const VALUE_CLASS = 'text-lg font-semibold tabular-nums'
const HEAD_CLASS = 'px-3 py-1 text-start font-medium'
const ROW_LINE = 'border-b border-amber-200 dark:border-amber-900'

function fixed(value: number | null, digits: number): string {
  return value === null ? '—' : value.toFixed(digits)
}

// An enthalpy with its sign, or a dash.
function joules(value: number | null): string {
  if (value === null) return '—'
  return `${value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)} J/g`
}

function TgaCards({ tga }: { tga: TgaResult }) {
  const { t } = useTranslation()
  const lossAt = [tga.t5, tga.t10, tga.t50]
    .map((value) => (value === null ? t('thermal.tga.notReached') : `${value.toFixed(0)} °C`))
    .join(' · ')
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className={CARD_CLASS}>
        <h3 className="font-semibold">{t('thermal.tga.title')}</h3>
        <dl className="space-y-3">
          {tga.initial_mass_mg !== null ? (
            <div>
              <dt className={TERM_CLASS}>{t('thermal.tga.initial')}</dt>
              <dd className={VALUE_CLASS} dir="ltr">
                {tga.initial_mass_mg.toFixed(3)} mg
              </dd>
            </div>
          ) : null}
          <div>
            <dt className={TERM_CLASS}>{t('thermal.tga.residue')}</dt>
            <dd className={VALUE_CLASS} dir="ltr">
              {tga.residue.toFixed(2)} %
            </dd>
            {tga.residue_mg !== null ? (
              <dd className={NOTE_CLASS}>
                {t('thermal.tga.residueMg', { value: tga.residue_mg.toFixed(3) })}
              </dd>
            ) : null}
            {tga.residue_molar !== null && tga.molar_mass !== null ? (
              <dd className={NOTE_CLASS}>
                {t('thermal.tga.residueMolar', {
                  value: tga.residue_molar.toFixed(2),
                  molar: tga.molar_mass,
                })}
              </dd>
            ) : null}
          </div>
          <div>
            <dt className={TERM_CLASS}>{t('thermal.tga.lossAt')}</dt>
            <dd className="font-semibold tabular-nums" dir="ltr">
              {lossAt}
            </dd>
          </div>
        </dl>
      </div>
      <div className={CARD_CLASS}>
        <h3 className="font-semibold">{t('thermal.tga.steps')}</h3>
        {tga.steps.length === 0 ? (
          <p className="text-sm">{t('thermal.tga.noSteps', { min: tga.min_step })}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className={ROW_LINE}>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.tga.step')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.tga.range')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.tga.peak')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.tga.loss')}
                  </th>
                  {tga.initial_mass_mg !== null ? (
                    <th scope="col" className={HEAD_CLASS}>
                      {t('thermal.tga.lossMg')}
                    </th>
                  ) : null}
                  {tga.molar_mass !== null ? (
                    <>
                      <th scope="col" className={HEAD_CLASS}>
                        {t('thermal.tga.molar')}
                      </th>
                      <th scope="col" className={HEAD_CLASS}>
                        {t('thermal.tga.species')}
                      </th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {tga.steps.map((step, index) => (
                  <tr key={step.peak} className="tabular-nums">
                    <td className="px-3 py-1">{index + 1}</td>
                    <td className="px-3 py-1" dir="ltr">
                      {step.onset.toFixed(0)} – {step.endset.toFixed(0)}
                    </td>
                    <td className="px-3 py-1">{step.peak.toFixed(1)}</td>
                    <td className="px-3 py-1 font-semibold" dir="ltr">
                      {formatLoss(step.loss)}
                    </td>
                    {tga.initial_mass_mg !== null ? (
                      <td className="px-3 py-1">{fixed(step.loss_mg, 3)}</td>
                    ) : null}
                    {tga.molar_mass !== null ? (
                      <>
                        <td className="px-3 py-1">{fixed(step.molar_loss, 2)}</td>
                        <td className="px-3 py-1" dir="ltr">
                          {step.species.length > 0 ? step.species.join(' / ') : '—'}
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={NOTE_CLASS}>
          {t('thermal.tga.method', { smoothing: tga.smoothing, min: tga.min_step })}
        </p>
        {tga.molar_mass !== null ? (
          <p className={NOTE_CLASS}>{t('thermal.tga.speciesNote')}</p>
        ) : null}
      </div>
    </div>
  )
}

function DscCards({ dsc }: { dsc: DscResult }) {
  const { t } = useTranslation()
  const glass = dsc.glass_transition
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className={CARD_CLASS}>
        <h3 className="font-semibold">{t('thermal.dsc.title')}</h3>
        <dl className="space-y-3">
          <div>
            <dt className={TERM_CLASS}>{t('thermal.dsc.tg')}</dt>
            {glass ? (
              <>
                <dd className={VALUE_CLASS} dir="ltr">
                  {t('thermal.dsc.tgValue', { midpoint: glass.midpoint.toFixed(1) })}
                </dd>
                <dd className={NOTE_CLASS}>
                  {t('thermal.dsc.tgRange', {
                    onset: glass.onset.toFixed(1),
                    endset: glass.endset.toFixed(1),
                    deltaCp: glass.delta_cp.toFixed(3),
                  })}
                </dd>
              </>
            ) : (
              <dd className="text-sm">{t('thermal.dsc.noTg')}</dd>
            )}
          </div>
          <div>
            <dt className={TERM_CLASS}>{t('thermal.dsc.melting')}</dt>
            <dd className={VALUE_CLASS} dir="ltr">
              {joules(dsc.melting_enthalpy)}
            </dd>
          </div>
          <div>
            <dt className={TERM_CLASS}>{t('thermal.dsc.cold')}</dt>
            <dd className={VALUE_CLASS} dir="ltr">
              {joules(dsc.cold_crystallization_enthalpy)}
            </dd>
          </div>
          <div>
            <dt className={TERM_CLASS}>{t('thermal.dsc.crystallinity')}</dt>
            {dsc.crystallinity !== null ? (
              <dd className={VALUE_CLASS} dir="ltr">
                {dsc.crystallinity.toFixed(1)} %
              </dd>
            ) : (
              <dd className="text-sm">
                {dsc.reference_enthalpy === null ? t('thermal.dsc.crystallinityNone') : '—'}
              </dd>
            )}
          </div>
        </dl>
      </div>
      <div className={CARD_CLASS}>
        <h3 className="font-semibold">{t('thermal.dsc.peaks')}</h3>
        {dsc.peaks.length === 0 ? (
          <p className="text-sm">{t('thermal.dsc.noPeaks', { min: dsc.min_enthalpy })}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead>
                <tr className={ROW_LINE}>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.dsc.kind')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.dsc.range')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.dsc.peak')}
                  </th>
                  <th scope="col" className={HEAD_CLASS}>
                    {t('thermal.dsc.enthalpy')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {dsc.peaks.map((peak) => (
                  <tr key={peak.peak} className="tabular-nums">
                    <td className="px-3 py-1">{t(`thermal.dsc.kindOption.${peak.kind}`)}</td>
                    <td className="px-3 py-1" dir="ltr">
                      {peak.onset.toFixed(1)} – {peak.endset.toFixed(1)}
                    </td>
                    <td className="px-3 py-1">{peak.peak.toFixed(1)}</td>
                    <td className="px-3 py-1 font-semibold" dir="ltr">
                      {`${peak.enthalpy < 0 ? '−' : ''}${Math.abs(peak.enthalpy).toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={NOTE_CLASS}>{t('thermal.dsc.method', { rate: dsc.heating_rate })}</p>
        {dsc.crystallinity !== null ? (
          <p className={NOTE_CLASS}>{t('thermal.dsc.crystallinityNote')}</p>
        ) : null}
      </div>
    </div>
  )
}

interface ThermalResultsProps {
  outcome: ThermalOutcome
  csvName: string
  // The name of a saved picture of the chart, without its ending.
  pictureName: string
}

export function ThermalResults({ outcome, csvName, pictureName }: ThermalResultsProps) {
  const { t } = useTranslation()
  const dark = useIsDark()
  const { result } = outcome
  const [chart, setChart] = useState<ECharts | null>(null)
  const [format, setFormat] = useState<XrdPictureFormat>('png')
  const [pictureError, setPictureError] = useState<string | null>(null)
  const labels = useMemo(
    () => ({
      mass: t('thermal.series.mass'),
      dtg: t('thermal.series.dtg'),
      heatFlow: t('thermal.series.heatFlow'),
      baselines: t('thermal.series.baselines'),
      peaks: t('thermal.series.peaks'),
      glassTransition: t('thermal.series.glassTransition'),
      temperature: t('thermal.axisName.temperature'),
      massAxis: t('thermal.axisName.mass'),
      dtgAxis: t('thermal.axisName.dtg'),
      heatFlowAxis: (endo: 'down' | 'up') =>
        t(endo === 'down' ? 'thermal.axisName.heatFlowDown' : 'thermal.axisName.heatFlowUp'),
    }),
    [t],
  )
  const chartOption = useMemo(() => buildThermalOption(outcome, labels), [outcome, labels])
  const tga = result.mode === 'tga' ? result.tga : null
  const dsc = result.mode === 'dsc' ? result.dsc : null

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

  const table = tga ? 'steps' : 'peaks'
  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white/70 p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/60">
      {tga ? <TgaCards tga={tga} /> : null}
      {dsc ? <DscCards dsc={dsc} /> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() =>
            saveCsv(csvName.replace('-peaks.csv', '-curve.csv'), thermalCurveCsv(result))
          }
          className={BUTTON_CLASS}
        >
          {t('thermal.downloadCurve')}
        </button>
        <button
          type="button"
          onClick={() =>
            saveCsv(csvName.replace('-peaks.csv', `-${table}.csv`), thermalTableCsv(result))
          }
          className={BUTTON_CLASS}
        >
          {t(tga ? 'thermal.downloadSteps' : 'thermal.downloadPeaks')}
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
        label={t('thermal.chartLabel')}
        height={CHART_HEIGHT}
        onReady={setChart}
      />
    </section>
  )
}
