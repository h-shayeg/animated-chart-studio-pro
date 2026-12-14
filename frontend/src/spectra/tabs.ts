export type SpectrumTabId =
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
  | 'tpdr'

export type TabId = 'chart' | SpectrumTabId

export interface SpectrumTab {
  id: SpectrumTabId
  // The roadmap issue of a tool that is not built yet.
  issue: number | null
}

export const REPO_URL = 'https://github.com/h-shayeg/animated-chart-studio'

export const SPECTRUM_TABS: SpectrumTab[] = [
  { id: 'xrd', issue: null },
  { id: 'raman', issue: null },
  { id: 'ftir', issue: null },
  { id: 'uvvis', issue: null },
  { id: 'pl', issue: null },
  { id: 'xps', issue: null },
  { id: 'eds', issue: null },
  { id: 'xas', issue: null },
  { id: 'nmr', issue: null },
  { id: 'ms', issue: null },
  { id: 'thermal', issue: null },
  { id: 'tpdr', issue: null },
]

export const TAB_IDS: TabId[] = ['chart', ...SPECTRUM_TABS.map((tab) => tab.id)]
