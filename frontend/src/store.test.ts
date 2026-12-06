import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useDatasetStore } from './store'

const dataset = {
  filename: 'a.csv',
  rows: 1,
  columns: [{ name: 'x', kind: 'numeric', missing: 0 }],
  data: [{ x: 1 }],
}

beforeEach(() => {
  useDatasetStore.getState().reset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('stores the parsed dataset after a successful upload', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(dataset) })
  vi.stubGlobal('fetch', fetchMock)

  await useDatasetStore.getState().loadFile(new File(['x\n1\n'], 'a.csv', { type: 'text/csv' }))

  const state = useDatasetStore.getState()
  expect(state.status).toBe('ready')
  expect(state.dataset).toEqual(dataset)
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  expect(url).toBe('/api/v1/datasets/parse')
  expect(init.method).toBe('POST')
  expect(init.body).toBeInstanceOf(FormData)
})

it('keeps the server message when the upload is rejected', async () => {
  const rejection = { ok: false, status: 422, json: () => Promise.resolve({ detail: 'Bad file.' }) }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(rejection))

  await useDatasetStore.getState().loadFile(new File(['x'], 'a.txt'))

  const state = useDatasetStore.getState()
  expect(state.status).toBe('error')
  expect(state.error).toBe('Bad file.')
  expect(state.dataset).toBeNull()
})

it('goes back to the empty state on reset', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(dataset) }),
  )
  await useDatasetStore.getState().loadFile(new File(['x\n1\n'], 'a.csv'))

  useDatasetStore.getState().reset()

  const state = useDatasetStore.getState()
  expect(state.status).toBe('idle')
  expect(state.dataset).toBeNull()
})

const SAVED = {
  projectId: 'p1',
  projectName: 'Ni foam',
  datasetId: 'd1',
  analysisId: 'a1',
  analysisName: 'Sales',
}

function work(file: File | null, settings: Record<string, unknown> | null) {
  return {
    tool: 'chart' as const,
    file,
    header: true,
    settings,
    result: null,
    saved: SAVED,
    token: 7,
  }
}

it('opens a saved chart: reads its file and restores the chart in one step', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(dataset) }),
  )

  await useDatasetStore
    .getState()
    .openSaved(work(new File(['x\n1\n'], 'a.csv'), { config: { type: 'bar', title: 'Kept' } }))

  const state = useDatasetStore.getState()
  expect(state.dataset).toEqual(dataset)
  expect(state.opened?.saved).toEqual(SAVED)
  expect(state.opened?.token).toBe(7)
  expect(state.opened?.config).toMatchObject({ type: 'bar', title: 'Kept' })
})

it('opens a saved file in the chart tab with the default chart', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(dataset) }),
  )

  await useDatasetStore.getState().openSaved(work(new File(['x\n1\n'], 'a.csv'), null))

  expect(useDatasetStore.getState().opened?.config).toBeNull()
})

it('says so when the file of a saved chart was deleted', async () => {
  await useDatasetStore.getState().openSaved(work(null, { config: {} }))

  const state = useDatasetStore.getState()
  expect(state.dataset).toBeNull()
  expect(state.opened?.fileMissing).toBe(true)
})

it('remembers where a chart was saved, and forgets it for a new file', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(dataset) }),
  )
  useDatasetStore.getState().setSaved(SAVED)
  expect(useDatasetStore.getState().opened).toEqual({
    saved: SAVED,
    config: null,
    fileMissing: false,
    token: 0,
  })

  await useDatasetStore.getState().loadFile(new File(['x\n1\n'], 'b.csv'))

  expect(useDatasetStore.getState().opened).toBeNull()
})
