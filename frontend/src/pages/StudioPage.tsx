import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { openFeatures, useAccessStore } from '../access/store'

import { ChartStudio } from '../components/ChartStudio'
import { ComingSoon } from '../components/ComingSoon'
import { DataTable } from '../components/DataTable'
import { LockedTool } from '../components/LockedTool'
import { RamanWorkspace } from '../components/RamanWorkspace'
import { RibbonTabs } from '../components/Ribbon'
import { SummaryPanel } from '../components/SummaryPanel'
import { UploadPanel } from '../components/UploadPanel'
import { XrdWorkspace } from '../components/XrdWorkspace'
import { SPECTRUM_TABS, type SpectrumTabId, type TabId } from '../spectra/tabs'
import { useDatasetStore } from '../store'

// The studio: the chart tab and a tab for each spectrum tool.
export function StudioPage() {
  const { t } = useTranslation()
  const dataset = useDatasetStore((state) => state.dataset)
  const [tab, setTab] = useState<TabId>('chart')
  const datasetKey = dataset
    ? `${dataset.filename}:${dataset.columns.map((column) => column.name).join('|')}`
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
      <main className={`mx-auto max-w-6xl px-4 pb-16 ${tab === 'chart' ? 'pt-8' : 'pt-0'}`}>
        <div hidden={tab !== 'chart'} className="space-y-10">
          <section className="space-y-3 text-center">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              {t('app.title')}
            </h1>
            <p className="mx-auto max-w-2xl text-slate-600 dark:text-slate-400">
              {t('app.tagline')}
            </p>
          </section>
          {dataset ? (
            <>
              <ChartStudio key={datasetKey} dataset={dataset} />
              {dataset.summary ? <SummaryPanel summary={dataset.summary} /> : null}
              <DataTable dataset={dataset} />
            </>
          ) : (
            <UploadPanel />
          )}
        </div>
        <div hidden={tab !== 'xrd'}>{tool('xrd', <XrdWorkspace />)}</div>
        <div hidden={tab !== 'raman'}>{tool('raman', <RamanWorkspace />)}</div>
        {soon}
      </main>
    </>
  )
}
