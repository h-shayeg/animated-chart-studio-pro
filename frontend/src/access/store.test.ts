import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { jsonResponse, stubApi } from '../test-utils'
import { FREE_GUESS, openFeatures, useAccessStore } from './store'

const PRO = {
  plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
  ends_at: '2027-01-05T08:00:00Z',
  features: ['chart', 'raman', 'xrd'],
}

beforeEach(() => {
  useAccessStore.setState({ access: null, status: 'unknown' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('keeps what the server says the user may use', async () => {
  stubApi({ 'GET /api/v1/access': () => jsonResponse(PRO) })

  await useAccessStore.getState().load()

  expect(useAccessStore.getState()).toMatchObject({ access: PRO, status: 'ready' })
  expect(openFeatures(useAccessStore.getState())).toEqual(['chart', 'raman', 'xrd'])
})

it('guesses that only the free tools are open until the server answers', () => {
  expect(openFeatures(useAccessStore.getState())).toEqual(FREE_GUESS)
})

it('falls back to the free tools when the server cannot be asked', async () => {
  stubApi({ 'GET /api/v1/access': () => jsonResponse({ detail: 'down' }, 503) })

  await useAccessStore.getState().load()

  expect(useAccessStore.getState().status).toBe('error')
  expect(openFeatures(useAccessStore.getState())).toEqual(FREE_GUESS)
})
