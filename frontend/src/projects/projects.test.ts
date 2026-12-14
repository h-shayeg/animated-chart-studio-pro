import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, sendJson } from '../api'
import i18n from '../i18n'
import { jsonResponse, sentForm, stubApi } from '../test-utils'
import { isSavableTool, projectsApi } from './api'
import { needsBiggerPlan, projectErrorKey } from './errors'
import { formatBytes, fullness } from './format'
import { openAnalysisUrl, openDatasetUrl } from './saved'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('refusals with a code', () => {
  it('reads the code and the message of a refusal', async () => {
    stubApi({
      'POST /api/v1/projects': () =>
        jsonResponse(
          { detail: { code: 'project_limit', message: 'Your plan keeps up to 3 projects.' } },
          403,
        ),
    })

    const error = await projectsApi.create('Fourth').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 403,
      code: 'project_limit',
      message: 'Your plan keeps up to 3 projects.',
    })
  })

  it('keeps plain refusals without a code', async () => {
    stubApi({ 'GET /x': () => jsonResponse({ detail: 'Sign in to continue.' }, 401) })

    const error = await sendJson('GET', '/x').catch((caught: unknown) => caught)

    expect(error).toMatchObject({ status: 401, code: null, message: 'Sign in to continue.' })
  })

  it('falls back to the status for a body that is not a refusal', async () => {
    stubApi({ 'GET /x': () => jsonResponse({ detail: [{ msg: 'field required' }] }, 422) })

    const error = await sendJson('GET', '/x').catch((caught: unknown) => caught)

    expect(error).toMatchObject({ status: 422, code: null })
    expect((error as Error).message).toBe('Request failed with status 422')
  })
})

describe('the message of a failed request', () => {
  it.each([
    ['project_limit', 403, 'projects.errors.projectLimit'],
    ['storage_full', 403, 'projects.errors.storageFull'],
    ['tool_not_in_plan', 403, 'projects.errors.toolNotInPlan'],
    ['too_large', 413, 'projects.errors.tooLarge'],
    ['not_found', 404, 'projects.errors.notFound'],
    ['file_damaged', 500, 'projects.errors.fileDamaged'],
    [null, 413, 'projects.errors.fileTooLarge'],
    [null, 422, 'projects.errors.unreadable'],
    [null, 401, 'auth.errors.signedOut'],
    [null, 500, 'auth.errors.unknown'],
  ])('code %s with status %s', (code, status, key) => {
    expect(projectErrorKey(new ApiError('x', status, code))).toBe(key)
  })

  it('blames the network when there was no answer', () => {
    expect(projectErrorKey(new TypeError('Failed to fetch'))).toBe('auth.errors.network')
  })

  it('offers the plans only when a bigger plan would help', () => {
    expect(needsBiggerPlan(new ApiError('x', 403, 'storage_full'))).toBe(true)
    expect(needsBiggerPlan(new ApiError('x', 403, 'tool_not_in_plan'))).toBe(true)
    expect(needsBiggerPlan(new ApiError('x', 413, 'too_large'))).toBe(false)
    expect(needsBiggerPlan(new Error('x'))).toBe(false)
  })
})

describe('sizes', () => {
  const t = i18n.getFixedT('en')
  const fa = i18n.getFixedT('fa')

  it('shows bytes, kilobytes, megabytes and gigabytes', () => {
    expect(formatBytes(820, 'en', t)).toBe('820 bytes')
    expect(formatBytes(4300, 'en', t)).toBe('4.2 KB')
    expect(formatBytes(1.5 * 1024 * 1024, 'en', t)).toBe('1.5 MB')
    expect(formatBytes(2048 * 1024 * 1024, 'en', t)).toBe('2 GB')
  })

  it('uses Persian digits in Persian', () => {
    expect(formatBytes(50 * 1024 * 1024, 'fa', fa)).toBe('۵۰ مگابایت')
  })

  it('says how full a limit is', () => {
    expect(fullness(1, 4)).toBe(0.25)
    expect(fullness(9, 4)).toBe(1)
    expect(fullness(9, null)).toBe(0)
    expect(fullness(0, 0)).toBe(1)
  })
})

describe('addresses and tools', () => {
  it('names the tools whose work can be saved', () => {
    expect(isSavableTool('raman')).toBe(true)
    expect(isSavableTool('ftir')).toBe(true)
    expect(isSavableTool('uvvis')).toBe(true)
    expect(isSavableTool('pl')).toBe(true)
    expect(isSavableTool('xps')).toBe(true)
    expect(isSavableTool('eds')).toBe(true)
    expect(isSavableTool('xas')).toBe(true)
    expect(isSavableTool('nmr')).toBe(true)
    expect(isSavableTool('ms')).toBe(true)
    expect(isSavableTool('thermal')).toBe(true)
    expect(isSavableTool('tpdr')).toBe(true)
    expect(isSavableTool('gc')).toBe(false)
    expect(isSavableTool(null)).toBe(false)
  })

  it('opens saved work from the studio address', () => {
    expect(openAnalysisUrl('a1')).toBe('/?open=a1')
    expect(openDatasetUrl('d1', 'xrd')).toBe('/?file=d1&tool=xrd')
  })

  it('sends a file with its header setting', async () => {
    const fetchMock = stubApi({
      'POST /api/v1/projects/p1/datasets': () => jsonResponse({ id: 'd1' }, 201),
    })

    await projectsApi.upload('p1', new File(['x'], 'a.csv'), false)

    const body = sentForm(fetchMock, '/api/v1/projects/p1/datasets')
    expect(body.get('header')).toBe('false')
    expect((body.get('file') as File).name).toBe('a.csv')
  })

  it('reports a file that cannot be sent', async () => {
    stubApi({
      'POST /api/v1/projects/p1/datasets': () =>
        jsonResponse({ detail: { code: 'storage_full', message: 'Full.' } }, 403),
    })

    await expect(projectsApi.upload('p1', new File(['x'], 'a.csv'), true)).rejects.toMatchObject({
      code: 'storage_full',
    })
  })

  it('brings a saved file back under its own name', async () => {
    stubApi({ 'GET /api/v1/datasets/d1/file': () => new Response('x,y\n1,2\n') })

    const file = await projectsApi.download('d1', 'نمونه.csv')

    expect(file.name).toBe('نمونه.csv')
    expect(await file.text()).toBe('x,y\n1,2\n')
  })

  it('reports a saved file that cannot be read', async () => {
    stubApi({
      'GET /api/v1/datasets/d1/file': () =>
        jsonResponse({ detail: { code: 'file_damaged', message: 'Damaged.' } }, 500),
    })

    await expect(projectsApi.download('d1', 'a.csv')).rejects.toMatchObject({
      code: 'file_damaged',
    })
  })
})
