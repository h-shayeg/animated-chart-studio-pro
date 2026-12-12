import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { AuditEvent } from '../admin/api'
import { useAuthStore } from '../auth/store'
import i18n from '../i18n'
import { USER, jsonResponse, renderPage, stubApi } from '../test-utils'
import { AdminAuditPage } from './AdminAuditPage'

const EVENTS: AuditEvent[] = [
  {
    id: 'e1',
    created_at: '2026-12-12T08:00:00Z',
    action: 'payment.refunded',
    actor_email: 'boss@example.com',
    target_type: 'payment',
    target_id: 'p1',
    details: { amount: 5_003_470, reason: 'Bought twice' },
    ip_address: '203.0.113.7',
  },
  {
    id: 'e2',
    created_at: '2026-12-11T08:00:00Z',
    action: 'price.set',
    actor_email: null,
    target_type: 'plan',
    target_id: 'pro',
    details: { source: 'command line', days: 30 },
    ip_address: null,
  },
]

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
})

it('lists the changes, newest first, with who made them and from where', async () => {
  stubApi({
    'GET /api/v1/admin/audit?offset=0&limit=50': () => jsonResponse({ items: EVENTS, total: 2 }),
  })
  renderPage(<AdminAuditPage />, '/admin/audit')

  expect(await screen.findByText('Payment refunded')).toBeInTheDocument()
  expect(screen.getByText('Changes: 2')).toBeInTheDocument()
  expect(screen.getByText('boss@example.com')).toBeInTheDocument()
  expect(screen.getByText('from 203.0.113.7')).toBeInTheDocument()
  expect(
    screen.getByText('payment p1 · amount: 5003470 · reason: Bought twice'),
  ).toBeInTheDocument()
  expect(screen.getByText('Price set')).toBeInTheDocument()
  expect(screen.getByText('command line')).toBeInTheDocument()
  expect(screen.getByText('plan pro · days: 30')).toBeInTheDocument()
})

it('filters by kind and target', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/audit?offset=0&limit=50': () => jsonResponse({ items: EVENTS, total: 2 }),
    'GET /api/v1/admin/audit?action=price.&target=pro&offset=0&limit=50': () =>
      jsonResponse({ items: [], total: 0 }),
  })
  renderPage(<AdminAuditPage />, '/admin/audit')
  await screen.findByText('Payment refunded')

  fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'price.' } })
  fireEvent.change(screen.getByLabelText('Account id, payment id or plan code'), {
    target: { value: 'pro' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }))

  expect(await screen.findByText('Nothing matches.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('speaks Persian', async () => {
  await i18n.changeLanguage('fa')
  stubApi({
    'GET /api/v1/admin/audit?offset=0&limit=50': () => jsonResponse({ items: EVENTS, total: 2 }),
  })
  renderPage(<AdminAuditPage />, '/admin/audit')

  expect(await screen.findByText('برگشت پول')).toBeInTheDocument()
  expect(screen.getByText('تغییرها: ۲')).toBeInTheDocument()
  expect(screen.getByText('خط فرمان')).toBeInTheDocument()
})

it('explains a failed request', async () => {
  stubApi({
    'GET /api/v1/admin/audit?offset=0&limit=50': () => jsonResponse({ detail: 'x' }, 500),
  })
  renderPage(<AdminAuditPage />, '/admin/audit')

  expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
})
