import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { AdminUserRow } from '../admin/api'
import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, stubApi } from '../test-utils'
import { AdminUsersPage } from './AdminUsersPage'

const ROW: AdminUserRow = {
  id: 'u1',
  email: 'sara@example.com',
  display_name: 'Sara',
  role: 'admin',
  is_active: false,
  email_verified: false,
  created_at: '2026-12-01T08:00:00Z',
  last_login_at: null,
  plan: 'pro',
  ends_at: '2027-01-01T08:00:00Z',
}

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('lists the accounts with their plan and state', async () => {
  stubApi({
    'GET /api/v1/admin/users?offset=0&limit=25': () => jsonResponse({ items: [ROW], total: 1 }),
  })
  renderPage(<AdminUsersPage />, '/admin/users')

  expect(await screen.findByRole('link', { name: 'sara@example.com' })).toHaveAttribute(
    'href',
    '/admin/users/u1',
  )
  expect(screen.getByText('Accounts: 1')).toBeInTheDocument()
  for (const badge of ['admin', 'switched off', 'email not confirmed', 'never', 'pro']) {
    expect(screen.getByText(badge)).toBeInTheDocument()
  }
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
})

it('searches and turns the pages', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/users?offset=0&limit=25': () => jsonResponse({ items: [ROW], total: 60 }),
    'GET /api/v1/admin/users?q=sara&offset=0&limit=25': () =>
      jsonResponse({ items: [ROW], total: 30 }),
    'GET /api/v1/admin/users?q=sara&offset=25&limit=25': () =>
      jsonResponse({ items: [], total: 30 }),
  })
  renderPage(<AdminUsersPage />, '/admin/users')
  expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Address or name'), { target: { value: 'sara' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
  expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))

  expect(await screen.findByText('No accounts match.')).toBeInTheDocument()
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
})

it('explains a failed request', async () => {
  stubApi({
    'GET /api/v1/admin/users?offset=0&limit=25': () => jsonResponse({ detail: 'No.' }, 403),
  })
  renderPage(<AdminUsersPage />, '/admin/users')

  expect(await screen.findByRole('alert')).toHaveTextContent('This page is for admins.')
})
