import { screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderApp, stubApi } from '../test-utils'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubShell() {
  return {
    'GET /health': () => jsonResponse({ status: 'ok', version: '1' }),
    'GET /api/v1/auth/me': () => jsonResponse({ ...USER, role: 'admin' }),
    'GET /api/v1/access': () =>
      jsonResponse({ plan: null, ends_at: null, features: ['chart', 'xrd', 'raman'] }),
    'GET /api/v1/admin/payments': () => jsonResponse([]),
    'GET /api/v1/admin/plans': () => jsonResponse([]),
  }
}

it('opens the payments for an admin, with a tab for each part', async () => {
  stubApi(stubShell())
  renderApp('/admin')

  expect(await screen.findByRole('heading', { name: 'Payments waiting' })).toBeInTheDocument()
  const tabs = screen.getByRole('navigation', { name: 'Admin' })
  expect(tabs).toHaveTextContent('PaymentsAccountsPlans and pricesAudit log')
  expect(screen.getByRole('link', { name: 'Payments' })).toHaveAttribute('aria-current', 'page')
})

it('opens another part from its tab address', async () => {
  stubApi(stubShell())
  renderApp('/admin/plans')

  expect(await screen.findByRole('heading', { name: 'Plans and prices' })).toBeInTheDocument()
})

it('sends anyone who is not an admin home', async () => {
  stubApi({ ...stubShell(), 'GET /api/v1/auth/me': () => jsonResponse(USER) })
  useAuthStore.setState({ user: null, status: 'unknown' })
  renderApp('/admin/users')

  expect(await screen.findByRole('tab', { name: 'Charts' })).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument()
})
