import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { vi } from 'vitest'

import App from './App'
import type { User } from './auth/api'
import { TestLocation } from './test-location'

export const USER: User = {
  id: '7f0c2f6e-1d2a-4c55-9a43-5b1e1f6f0a11',
  email: 'hadi@example.com',
  display_name: 'Hadi',
  locale: 'en',
  role: 'user',
  email_verified: false,
  created_at: '2026-12-06T08:00:00Z',
}

export function jsonResponse(body: unknown, status = 200): Response {
  if (status === 204) return new Response(null, { status })
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

type Handler = (init?: RequestInit) => Response | Promise<Response>

// Answers fetch calls by "METHOD /path". A call nobody expected fails the test.
export function stubApi(handlers: Record<string, Handler>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`
    const handler = handlers[key]
    if (!handler) throw new Error(`Unexpected request: ${key}`)
    return handler(init)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// The JSON body that was sent with the n-th call to `key`.
export function sentBody(fetchMock: ReturnType<typeof stubApi>, key: string, n = 0): unknown {
  const calls = fetchMock.mock.calls.filter(
    ([url, init]) => `${init?.method ?? 'GET'} ${url}` === key,
  )
  const init = calls[n]?.[1]
  return init?.body ? JSON.parse(String(init.body)) : undefined
}

// The form that was sent with the first call to `url`.
export function sentForm(fetchMock: ReturnType<typeof stubApi>, url: string): FormData {
  const body = fetchMock.mock.calls.find(([called]) => called === url)?.[1]?.body
  if (!(body instanceof FormData)) throw new Error(`No form was sent to ${url}`)
  return body
}

export function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

// Shows one page at `path`, with a marker that tells which address the router ends up at.
export function renderPage(page: ReactElement, path: string, route = path.split('?')[0]) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={page} />
        <Route path="*" element={<TestLocation />} />
      </Routes>
    </MemoryRouter>,
  )
}
