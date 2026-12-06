import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAccessStore } from './access/store'
import { useAuthStore } from './auth/store'
import i18n, { applyLanguage } from './i18n'
import { useDatasetStore } from './store'
import { renderApp } from './test-utils'

const dataset = {
  filename: 'sample-sales.csv',
  rows: 2,
  columns: [
    { name: 'month', kind: 'datetime', missing: 0 },
    { name: 'sales', kind: 'numeric', missing: 1 },
  ],
  data: [
    { month: '2025-01-01', sales: 120 },
    { month: '2025-02-01', sales: null },
  ],
}

const FREE_ACCESS = {
  plan: { code: 'free', name_en: 'Free', name_fa: 'رایگان' },
  ends_at: null,
  features: ['chart', 'xrd'],
}

function stubBackend(healthy = true) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/health') {
        return healthy ? Promise.resolve({ ok: true }) : Promise.reject(new Error('network'))
      }
      if (url === '/api/v1/auth/me') {
        return Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({}) })
      }
      if (url === '/api/v1/access') {
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(FREE_ACCESS) })
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(dataset) })
    }),
  )
}

beforeEach(() => {
  useDatasetStore.getState().reset()
  useAuthStore.setState({ user: null, status: 'unknown' })
  useAccessStore.setState({ access: null, status: 'unknown' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('shows the title and reports the backend as online', async () => {
  stubBackend()
  renderApp()

  expect(screen.getByRole('heading', { name: 'Animated Chart Studio' })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByTestId('backend-status')).toHaveTextContent('online'))
})

it('reports the backend as offline when it cannot be reached', async () => {
  stubBackend(false)
  renderApp()

  await waitFor(() => expect(screen.getByTestId('backend-status')).toHaveTextContent('offline'))
})

it('loads the sample data and shows it as a table', async () => {
  stubBackend()
  renderApp()

  fireEvent.click(screen.getByRole('button', { name: 'Try sample data' }))

  expect(await screen.findByRole('columnheader', { name: /sales/ })).toBeInTheDocument()
  expect(screen.getByText('2025-01-01')).toBeInTheDocument()
  expect(screen.getByText('1 missing')).toBeInTheDocument()
})

it('shows the statistical summary that comes with the data', async () => {
  const numeric = {
    count: 1,
    mean: 120,
    std: null,
    min: 120,
    q25: 120,
    median: 120,
    q75: 120,
    max: 120,
  }
  const withSummary = {
    ...dataset,
    summary: {
      rows: 2,
      columns: [
        { name: 'month', kind: 'datetime', missing: 0, unique: 2, numeric: null, top_values: [] },
        { name: 'sales', kind: 'numeric', missing: 1, unique: 1, numeric, top_values: [] },
      ],
      correlation: null,
    },
  }
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === '/health'
        ? Promise.resolve({ ok: true })
        : Promise.resolve({ ok: true, json: () => Promise.resolve(withSummary) }),
    ),
  )
  renderApp()

  fireEvent.click(screen.getByRole('button', { name: 'Try sample data' }))

  expect(await screen.findByRole('heading', { name: 'Statistical summary' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Number columns' })).toBeInTheDocument()
})

it('shows the data without a summary when none came with it', async () => {
  stubBackend()
  renderApp()

  fireEvent.click(screen.getByRole('button', { name: 'Try sample data' }))

  expect(await screen.findByRole('heading', { name: 'Your data' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Statistical summary' })).not.toBeInTheDocument()
})

it('returns to the upload panel when another file is chosen', async () => {
  stubBackend()
  renderApp()

  fireEvent.click(screen.getByRole('button', { name: 'Try sample data' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Choose another file' }))

  expect(screen.getByTestId('dropzone')).toBeInTheDocument()
})

it('switches the interface to Persian with a right-to-left layout', async () => {
  stubBackend()
  renderApp()

  fireEvent.click(screen.getByRole('button', { name: 'فارسی' }))

  await waitFor(() => expect(document.documentElement.dir).toBe('rtl'))
  expect(document.documentElement.lang).toBe('fa')
})

it('shows the sign-in page at its own address', async () => {
  stubBackend()
  renderApp('/signin')

  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Animated Chart Studio' })).not.toBeInTheDocument()
})

it('sends an unknown address to the studio', async () => {
  stubBackend()
  renderApp('/no-such-page')

  expect(await screen.findByRole('heading', { name: 'Animated Chart Studio' })).toBeInTheDocument()
})

it('asks the server who is signed in when the page opens', async () => {
  stubBackend()
  renderApp()

  await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'))
  expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
})

it('locks Raman for someone without a paid plan and offers to sign up', async () => {
  stubBackend()
  renderApp()
  await waitFor(() => expect(useAccessStore.getState().status).toBe('ready'))

  fireEvent.click(screen.getByRole('tab', { name: /Raman/ }))

  expect(screen.getByRole('tab', { name: /Raman/ })).toHaveTextContent('needs a paid plan')
  expect(
    screen.getByRole('heading', { name: 'Raman spectroscopy needs a paid plan' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Make an account' })).toHaveAttribute('href', '/signup')
  // XRD is free: its tab has no lock and its workspace is there.
  expect(screen.getByRole('tab', { name: 'XRD' })).not.toHaveTextContent('needs a paid plan')
})

it('opens Raman for a plan that includes it', async () => {
  stubBackend()
  renderApp()
  await waitFor(() => expect(useAccessStore.getState().status).toBe('ready'))
  act(() =>
    useAccessStore.setState({
      access: { ...FREE_ACCESS, features: ['chart', 'xrd', 'raman'] },
      status: 'ready',
    }),
  )

  fireEvent.click(screen.getByRole('tab', { name: 'Raman' }))

  expect(screen.queryByRole('heading', { name: /needs a paid plan/ })).not.toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Import data' }).length).toBeGreaterThan(0)
})

it('asks again what the user may use after signing in', async () => {
  stubBackend()
  renderApp()
  await waitFor(() => expect(useAccessStore.getState().status).toBe('ready'))
  const calls = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => url === '/api/v1/access').length
  const before = calls()

  act(() =>
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'hadi@example.com',
        display_name: null,
        locale: 'en',
        role: 'user',
        email_verified: true,
        created_at: '2026-12-06T08:00:00Z',
      },
      status: 'signed-in',
    }),
  )

  await waitFor(() => expect(calls()).toBe(before + 1))
})
