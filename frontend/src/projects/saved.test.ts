import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, stubApi } from '../test-utils'
import type { SavedAnalysisDetail } from './api'
import { OpenError, openAnalysis, openDataset, savedHeader } from './saved'

const ANALYSIS: SavedAnalysisDetail = {
  id: 'a1',
  project_id: 'p1',
  project_name: 'Ni foam',
  dataset_id: 'd1',
  dataset_filename: 'si.csv',
  tool: 'xrd',
  name: 'Silicon peaks',
  size_bytes: 1200,
  created_at: '2026-12-06T08:00:00Z',
  updated_at: '2026-12-06T09:00:00Z',
  settings: { version: 1, header: false },
  result: { outcome: null },
}

afterEach(() => {
  vi.unstubAllGlobals()
})

it('opens an analysis with its file, settings and result', async () => {
  stubApi({
    'GET /api/v1/analyses/a1': () => jsonResponse(ANALYSIS),
    'GET /api/v1/datasets/d1/file': () => new Response('2theta,counts\n'),
  })

  const work = await openAnalysis('a1')

  expect(work.tool).toBe('xrd')
  expect(work.header).toBe(false)
  expect(work.file?.name).toBe('si.csv')
  expect(await work.file?.text()).toBe('2theta,counts\n')
  expect(work.result).toEqual({ outcome: null })
  expect(work.saved).toEqual({
    projectId: 'p1',
    projectName: 'Ni foam',
    datasetId: 'd1',
    analysisId: 'a1',
    analysisName: 'Silicon peaks',
  })
})

it('opens an analysis whose file was deleted without a file', async () => {
  stubApi({
    'GET /api/v1/analyses/a1': () =>
      jsonResponse({ ...ANALYSIS, dataset_id: null, dataset_filename: null }),
  })

  const work = await openAnalysis('a1')

  expect(work.file).toBeNull()
  expect(work.saved.datasetId).toBeNull()
})

it('refuses an analysis of a tool this page does not have', async () => {
  stubApi({ 'GET /api/v1/analyses/a1': () => jsonResponse({ ...ANALYSIS, tool: 'thermal' }) })

  await expect(openAnalysis('a1')).rejects.toBeInstanceOf(OpenError)
})

it('opens a saved file in a tool, with its header setting', async () => {
  stubApi({
    'GET /api/v1/datasets/d1': () =>
      jsonResponse({
        id: 'd1',
        project_id: 'p1',
        project_name: 'Ni foam',
        filename: 'graphene.txt',
        size_bytes: 10,
        row_count: 2,
        has_header: false,
        columns: [],
        created_at: '2026-12-06T08:00:00Z',
      }),
    'GET /api/v1/datasets/d1/file': () => new Response('1 2\n3 4\n'),
  })

  const first = await openDataset('d1', 'raman')
  const second = await openDataset('d1', 'raman')

  expect(first.tool).toBe('raman')
  expect(first.header).toBe(false)
  expect(first.file?.name).toBe('graphene.txt')
  expect(first.settings).toBeNull()
  expect(first.saved).toMatchObject({ datasetId: 'd1', analysisId: null, projectName: 'Ni foam' })
  expect(second.token).not.toBe(first.token)
})

it('reads the header setting of a save, or falls back', () => {
  expect(savedHeader({ header: false })).toBe(false)
  expect(savedHeader({ header: 'no' })).toBe(true)
  expect(savedHeader(null, false)).toBe(false)
})
