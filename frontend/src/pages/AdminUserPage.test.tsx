import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { AdminPlan, AdminUserDetail } from '../admin/api'
import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { AdminUserPage } from './AdminUserPage'

const PLANS: AdminPlan[] = [
  {
    code: 'free',
    name_en: 'Free',
    name_fa: 'رایگان',
    is_public: true,
    is_active: true,
    max_projects: 3,
    max_storage_mb: 50,
    features: ['chart', 'xrd'],
    prices: [],
  },
  {
    code: 'pro',
    name_en: 'Professional',
    name_fa: 'حرفه‌ای',
    is_public: true,
    is_active: true,
    max_projects: null,
    max_storage_mb: 2048,
    features: ['chart', 'raman', 'xrd'],
    prices: [],
  },
]

const DETAIL: AdminUserDetail = {
  id: 'u1',
  email: 'sara@example.com',
  display_name: 'Sara',
  role: 'user',
  is_active: true,
  email_verified: true,
  created_at: '2026-12-01T08:00:00Z',
  last_login_at: '2026-12-10T08:00:00Z',
  plan: 'pro',
  ends_at: '2099-01-01T08:00:00Z',
  locale: 'fa',
  features: ['chart', 'raman', 'xrd'],
  usage: {
    projects: 1,
    storage_bytes: 1024,
    max_projects: null,
    max_storage_bytes: 2048 * 1024 * 1024,
  },
  subscriptions: [
    {
      id: 's1',
      plan: 'pro',
      source: 'payment',
      status: 'active',
      starts_at: '2098-12-01T08:00:00Z',
      ends_at: '2099-01-01T08:00:00Z',
      revoked_at: null,
      reminded_at: '2098-12-29T08:00:00Z',
    },
  ],
  payments: [],
  events: [
    {
      id: 'e1',
      created_at: '2026-12-11T08:00:00Z',
      action: 'subscription.granted',
      actor_email: null,
      target_type: 'user',
      target_id: 'u1',
      details: { source: 'command line', plan: 'pro', days: 30 },
      ip_address: null,
    },
  ],
}

function show() {
  return renderPage(<AdminUserPage />, '/admin/users/u1', '/admin/users/:id')
}

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('shows the account with its plan, periods, work and changes', async () => {
  stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse(DETAIL),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
  })
  show()

  expect(await screen.findByRole('heading', { name: 'sara@example.com' })).toBeInTheDocument()
  expect(screen.getByText('Plan: Professional')).toBeInTheDocument()
  expect(screen.getByText('Emails in: فارسی')).toBeInTheDocument()
  expect(screen.getByText(/chart, raman, xrd/)).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Projects: 1 (no limit)' })).toBeInTheDocument()
  expect(screen.getByText('paid')).toBeInTheDocument()
  expect(screen.getByText(/reminded on/)).toBeInTheDocument()
  expect(screen.getByText('Plan given')).toBeInTheDocument()
  expect(screen.getByText('command line')).toBeInTheDocument()
  expect(screen.getByText('plan: pro · days: 30')).toBeInTheDocument()
  expect(screen.getByText('No payments.')).toBeInTheDocument()
})

it('gives days of a plan and shows the account again', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse(DETAIL),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
    'POST /api/v1/admin/users/u1/grant': () => jsonResponse({ ...DETAIL, display_name: 'Sara A.' }),
  })
  show()

  fireEvent.change(await screen.findByLabelText('Days'), { target: { value: '۷' } })
  fireEvent.click(screen.getByRole('button', { name: 'Give' }))

  expect(await screen.findByText('The days are added.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/admin/users/u1/grant')).toEqual({ plan: 'pro', days: 7 })
  expect(screen.getByText('Sara A.')).toBeInTheDocument()
})

it('takes back a plan only after asking', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse(DETAIL),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
    'POST /api/v1/admin/users/u1/revoke': () => jsonResponse({ ...DETAIL, subscriptions: [] }),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Take back Professional' }))
  expect(screen.getByText(/every period of Professional that has not ended/)).toBeInTheDocument()
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Take back Professional' })[0] as HTMLElement,
  )

  expect(await screen.findByText('The periods are taken back.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/admin/users/u1/revoke')).toEqual({ plan: 'pro' })
})

it('makes the account an admin and switches it off after asking', async () => {
  const answers = [
    { ...DETAIL, role: 'admin' },
    { ...DETAIL, role: 'admin', is_active: false },
  ]
  const fetchMock = stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse(DETAIL),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
    'PATCH /api/v1/admin/users/u1': () => jsonResponse(answers.shift()),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Make admin' }))
  await waitFor(() =>
    expect(sentBody(fetchMock, 'PATCH /api/v1/admin/users/u1')).toEqual({ role: 'admin' }),
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Switch the account off' }))
  expect(screen.getByText(/Its sessions end at once/)).toBeInTheDocument()
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Switch the account off' })[0] as HTMLElement,
  )

  expect(await screen.findByRole('button', { name: 'Switch the account on' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Make an ordinary user' })).toBeInTheDocument()
})

it('does not let an admin lock themself out', async () => {
  useAuthStore.setState({ user: { ...USER, id: 'u1', role: 'admin' }, status: 'signed-in' })
  stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse({ ...DETAIL, role: 'admin' }),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
  })
  show()

  expect(await screen.findByRole('button', { name: 'Make an ordinary user' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Switch the account off' })).toBeDisabled()
})

it('explains a refused change', async () => {
  stubApi({
    'GET /api/v1/admin/users/u1': () => jsonResponse(DETAIL),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
    'PATCH /api/v1/admin/users/u1': () =>
      jsonResponse({ detail: { code: 'own_account', message: 'No.' } }, 409),
  })
  show()

  fireEvent.click(await screen.findByRole('button', { name: 'Make admin' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('your own admin role')
})

it('says so when the account does not exist', async () => {
  stubApi({
    'GET /api/v1/admin/users/u1': () =>
      jsonResponse({ detail: { code: 'not_found', message: 'No.' } }, 404),
    'GET /api/v1/admin/plans': () => jsonResponse(PLANS),
  })
  show()

  expect(await screen.findByRole('alert')).toHaveTextContent('It was not found.')
})
