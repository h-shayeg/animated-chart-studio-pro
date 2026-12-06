import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ApiError } from '../api'
import { USER, jsonResponse, sentBody, stubApi } from '../test-utils'
import { useAuthStore } from './store'

beforeEach(() => {
  useAuthStore.setState({ user: null, status: 'unknown' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('knows who is signed in', async () => {
  stubApi({ 'GET /api/v1/auth/me': () => jsonResponse(USER) })

  await useAuthStore.getState().load()

  expect(useAuthStore.getState()).toMatchObject({ user: USER, status: 'signed-in' })
})

it('treats a 401 as nobody signed in', async () => {
  stubApi({ 'GET /api/v1/auth/me': () => jsonResponse({ detail: 'Sign in' }, 401) })

  await useAuthStore.getState().load()

  expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'anonymous' })
})

it('treats a server that cannot be reached as nobody signed in', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network'))))

  await useAuthStore.getState().load()

  expect(useAuthStore.getState().status).toBe('anonymous')
})

it('signs in and keeps the user', async () => {
  const fetchMock = stubApi({ 'POST /api/v1/auth/login': () => jsonResponse(USER) })

  await useAuthStore.getState().signIn('hadi@example.com', 'correct horse battery')

  expect(sentBody(fetchMock, 'POST /api/v1/auth/login')).toEqual({
    email: 'hadi@example.com',
    password: 'correct horse battery',
  })
  expect(useAuthStore.getState().status).toBe('signed-in')
})

it('passes a refused sign-in on with its status', async () => {
  stubApi({ 'POST /api/v1/auth/login': () => jsonResponse({ detail: 'wrong' }, 401) })

  const failure = useAuthStore.getState().signIn('hadi@example.com', 'wrong')

  await expect(failure).rejects.toEqual(new ApiError('wrong', 401))
  expect(useAuthStore.getState().status).toBe('unknown')
})

it('signs up and keeps the new user', async () => {
  const fetchMock = stubApi({ 'POST /api/v1/auth/register': () => jsonResponse(USER, 201) })

  await useAuthStore
    .getState()
    .signUp({ email: 'hadi@example.com', password: 'correct horse battery', locale: 'fa' })

  expect(sentBody(fetchMock, 'POST /api/v1/auth/register')).toMatchObject({ locale: 'fa' })
  expect(useAuthStore.getState().user).toEqual(USER)
})

it('forgets the user on signing out, even when the server cannot be reached', async () => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network'))))

  await expect(useAuthStore.getState().signOut()).rejects.toThrow('network')

  expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'anonymous' })
})
