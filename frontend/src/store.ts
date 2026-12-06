import { create } from 'zustand'

import { parseDataset, type Dataset } from './api'
import type { ChartConfig } from './chart/types'
import type { OpenedWork, SavedRef } from './projects/saved'
import { restoreChartConfig } from './projects/restore'

type Status = 'idle' | 'loading' | 'ready' | 'error'

// A chart opened from a project: where it is saved, and the chart to draw once the file is read.
export interface OpenedChart {
  saved: SavedRef
  config: ChartConfig | null
  // The file of the chart has been deleted, so there is nothing to draw.
  fileMissing: boolean
  // Changes each time saved work is opened, so the chart starts again from it; saving keeps it.
  token: number
}

interface DatasetState {
  dataset: Dataset | null
  file: File | null
  header: boolean
  status: Status
  error: string | null
  opened: OpenedChart | null
  loadFile: (file: File, header?: boolean) => Promise<void>
  setHeader: (header: boolean) => Promise<void>
  // Opens a saved chart, or a saved file, in the chart tab.
  openSaved: (work: OpenedWork) => Promise<void>
  setSaved: (saved: SavedRef) => void
  reset: () => void
}

export const useDatasetStore = create<DatasetState>()((set, get) => ({
  dataset: null,
  file: null,
  header: true,
  status: 'idle',
  error: null,
  opened: null,
  loadFile: async (file, header = true) => {
    // A new file from the computer is not saved anywhere yet.
    set({ opened: null })
    await read(file, header)
  },
  setHeader: async (header) => {
    const { file } = get()
    if (file) await read(file, header)
  },
  openSaved: async (work) => {
    if (!work.file) {
      set({
        dataset: null,
        file: null,
        status: 'idle',
        error: null,
        opened: { saved: work.saved, config: null, fileMissing: true, token: work.token },
      })
      return
    }
    set({ opened: null })
    // The chart is restored in the same step as the file appears, so it is drawn once.
    await read(work.file, work.header, (dataset) => ({
      opened: {
        saved: work.saved,
        config: work.settings ? restoreChartConfig(work.settings.config, dataset) : null,
        fileMissing: false,
        token: work.token,
      },
    }))
  },
  setSaved: (saved) => {
    const { opened } = get()
    set({
      opened: {
        config: opened?.config ?? null,
        fileMissing: false,
        token: opened?.token ?? 0,
        saved,
      },
    })
  },
  reset: () =>
    set({ dataset: null, file: null, header: true, status: 'idle', error: null, opened: null }),
}))

// Reads a file into the store, with anything else that should change once it is read.
async function read(
  file: File,
  header: boolean,
  extra: (dataset: Dataset) => Partial<DatasetState> = () => ({}),
): Promise<void> {
  useDatasetStore.setState({ status: 'loading', error: null, file, header })
  try {
    const dataset = await parseDataset(file, header)
    useDatasetStore.setState({ dataset, status: 'ready', ...extra(dataset) })
  } catch (error) {
    useDatasetStore.setState({
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}
