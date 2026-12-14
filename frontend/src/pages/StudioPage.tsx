import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { openFeatures, useAccessStore } from '../access/store'

import { ChartStudio } from '../components/ChartStudio'
import { ComingSoon } from '../components/ComingSoon'
import { DataTable } from '../components/DataTable'
import { LockedTool } from '../components/LockedTool'
import { FtirWorkspace } from '../components/FtirWorkspace'
import { RamanWorkspace } from '../components/RamanWorkspace'
import { UvVisWorkspace } from '../components/UvVisWorkspace'
import { MsWorkspace } from '../components/MsWorkspace'
import { NmrWorkspace } from '../components/NmrWorkspace'
import { PlWorkspace } from '../components/PlWorkspace'
import { XpsWorkspace } from '../components/XpsWorkspace'
import { EdsWorkspace } from '../components/EdsWorkspace'
import { XasWorkspace } from '../components/XasWorkspace'
import { RibbonTabs } from '../components/Ribbon'
import { ThermalWorkspace } from '../components/ThermalWorkspace'
import { TpdrWorkspace } from '../components/TpdrWorkspace'
import { SummaryPanel } from '../components/SummaryPanel'
import { UploadPanel } from '../components/UploadPanel'
import { XrdWorkspace } from '../components/XrdWorkspace'
import { isSavableTool } from '../projects/api'
import { openAnalysis, openDataset, type OpenedWork } from '../projects/saved'
import { SPECTRUM_TABS, type SpectrumTabId, type TabId } from '../spectra/tabs'
import { useDatasetStore } from '../store'

type Opening = 'idle' | 'loading' | 'failed'

const NOTE_CLASS =
  'rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-center text-sm text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200'
const ALERT_CLASS =
  'rounded-xl border border-amber-300 bg-amber-50 p-3 text-center text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200'

// Saved work named in the address: ?open=<analysis> or ?file=<file>&tool=<tool>. It is opened in
// its tool and the address is cleared, so going back or reloading does not open it twice.
function useOpenFromAddress(onOpened: (work: OpenedWork) => void): Opening {
  const [params, setParams] = useSearchParams()
  const [opening, setOpening] = useState<Opening>('idle')
  const handled = useRef<string | null>(null)
  const analysisId = params.get('open')
  const datasetId = params.get('file')
  const tool = params.get('tool')

  useEffect(() => {
    const key = analysisId ?? (datasetId && isSavableTool(tool) ? `${datasetId}:${tool}` : null)
    if (key === null || handled.current === key) return
    handled.current = key
    setParams({}, { replace: true })
    setOpening('loading')
    const request =
      analysisId !== null
        ? openAnalysis(analysisId)
        : openDataset(datasetId ?? '', isSavableTool(tool) ? tool : 'chart')
    request
      .then((work) => {
        onOpened(work)
        setOpening('idle')
      })
      .catch(() => setOpening('failed'))
  }, [analysisId, datasetId, tool, setParams, onOpened])

  return opening
}

// The studio: the chart tab and a tab for each spectrum tool.
export function StudioPage() {
  const { t } = useTranslation()
  const dataset = useDatasetStore((state) => state.dataset)
  const openedChart = useDatasetStore((state) => state.opened)
  const [tab, setTab] = useState<TabId>('chart')
  const [opened, setOpened] = useState<
    Partial<
      Record<
        | 'xrd'
        | 'raman'
        | 'ftir'
        | 'uvvis'
        | 'pl'
        | 'xps'
        | 'eds'
        | 'xas'
        | 'nmr'
        | 'ms'
        | 'thermal'
        | 'tpdr',
        OpenedWork
      >
    >
  >({})
  const onOpened = useCallback((work: OpenedWork) => {
    if (work.tool === 'chart') void useDatasetStore.getState().openSaved(work)
    else setOpened((current) => ({ ...current, [work.tool]: work }))
    setTab(work.tool)
  }, [])
  const opening = useOpenFromAddress(onOpened)
  const datasetKey = dataset
    ? `${dataset.filename}:${dataset.columns.map((column) => column.name).join('|')}:${openedChart?.token ?? 0}`
    : ''

  const open = useAccessStore(openFeatures)
  const accessKnown = useAccessStore((state) => state.status !== 'unknown')
  // Built tools the plan does not include. Tools still to come show "coming soon" instead.
  const locked = new Set<TabId>(
    SPECTRUM_TABS.filter((item) => item.issue === null && !open.includes(item.id)).map(
      (item) => item.id,
    ),
  )

  const waiting = SPECTRUM_TABS.find((item) => item.id === tab && item.issue !== null)
  let soon: ReactNode = null
  if (waiting) soon = <ComingSoon tab={waiting} />

  // The workspace of a tool, or what to show instead when the plan does not include it.
  const tool = (id: SpectrumTabId, workspace: ReactNode) => {
    if (!locked.has(id)) return workspace
    if (!accessKnown) return <p className="p-8 text-center text-sm">{t('access.locked.wait')}</p>
    return <LockedTool tab={id} />
  }

  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-4">
        <RibbonTabs active={tab} onChange={setTab} locked={accessKnown ? locked : undefined} />
      </div>
      {opening !== 'idle' ? (
        <div className="mx-auto mt-4 max-w-6xl px-4">
          {opening === 'loading' ? (
            <p role="status" className={NOTE_CLASS}>
              {t('projects.open.loading')}
            </p>
          ) : (
            <p role="alert" className={ALERT_CLASS}>
              {t('projects.open.failed')}
            </p>
          )}
        </div>
      ) : null}
      <main className={`mx-auto max-w-6xl px-4 pb-16 ${tab === 'chart' ? 'pt-8' : 'pt-0'}`}>
        <div hidden={tab !== 'chart'} className="space-y-10">
          <section className="space-y-3 text-center">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">{t('app.title')}</h1>
            <p className="mx-auto max-w-2xl text-slate-600 dark:text-slate-400">
              {t('app.tagline')}
            </p>
          </section>
          {openedChart?.fileMissing ? (
            <p role="status" className={ALERT_CLASS}>
              {t('projects.open.chartNoFile')}
            </p>
          ) : null}
          {dataset ? (
            <>
              <ChartStudio
                key={datasetKey}
                dataset={dataset}
                initialConfig={openedChart?.config ?? null}
              />
              {dataset.summary ? <SummaryPanel summary={dataset.summary} /> : null}
              <DataTable dataset={dataset} />
            </>
          ) : (
            <UploadPanel />
          )}
        </div>
        <div hidden={tab !== 'xrd'}>
          {tool('xrd', <XrdWorkspace key={opened.xrd?.token ?? 0} opened={opened.xrd} />)}
        </div>
        <div hidden={tab !== 'raman'}>
          {tool('raman', <RamanWorkspace key={opened.raman?.token ?? 0} opened={opened.raman} />)}
        </div>
        <div hidden={tab !== 'ftir'}>
          {tool('ftir', <FtirWorkspace key={opened.ftir?.token ?? 0} opened={opened.ftir} />)}
        </div>
        <div hidden={tab !== 'uvvis'}>
          {tool('uvvis', <UvVisWorkspace key={opened.uvvis?.token ?? 0} opened={opened.uvvis} />)}
        </div>
        <div hidden={tab !== 'pl'}>
          {tool('pl', <PlWorkspace key={opened.pl?.token ?? 0} opened={opened.pl} />)}
        </div>
        <div hidden={tab !== 'xps'}>
          {tool('xps', <XpsWorkspace key={opened.xps?.token ?? 0} opened={opened.xps} />)}
        </div>
        <div hidden={tab !== 'eds'}>
          {tool('eds', <EdsWorkspace key={opened.eds?.token ?? 0} opened={opened.eds} />)}
        </div>
        <div hidden={tab !== 'xas'}>
          {tool('xas', <XasWorkspace key={opened.xas?.token ?? 0} opened={opened.xas} />)}
        </div>
        <div hidden={tab !== 'nmr'}>
          {tool('nmr', <NmrWorkspace key={opened.nmr?.token ?? 0} opened={opened.nmr} />)}
        </div>
        <div hidden={tab !== 'ms'}>
          {tool('ms', <MsWorkspace key={opened.ms?.token ?? 0} opened={opened.ms} />)}
        </div>
        <div hidden={tab !== 'thermal'}>
          {tool(
            'thermal',
            <ThermalWorkspace key={opened.thermal?.token ?? 0} opened={opened.thermal} />,
          )}
        </div>
        <div hidden={tab !== 'tpdr'}>
          {tool('tpdr', <TpdrWorkspace key={opened.tpdr?.token ?? 0} opened={opened.tpdr} />)}
        </div>
        {soon}
      </main>
    </>
  )
}
