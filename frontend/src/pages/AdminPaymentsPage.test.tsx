import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import type { AdminPayment } from '../payments/api'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { AdminPaymentsPage } from './AdminPaymentsPage'

const WAITING: AdminPayment = {
  id: 'pay-1',
  status: 'pending',
  amount: 5_003_470,
  currency: 'IRR',
  plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
  period_days: 30,
  created_at: '2026-12-06T08:00:00Z',
  expires_at: '2026-12-07T08:00:00Z',
  claimed_at: '2026-12-06T08:10:00Z',
  paid_at: null,
  card: null,
  user_email: 'buyer@example.com',
  sender_card_last4: '4321',
  reference_id: null,
}

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('sends anyone who is not an admin home', () => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  renderPage(<AdminPaymentsPage />, '/admin/payments')

  expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
})

it('lists the payments waiting, with what the buyer said', async () => {
  stubApi({ 'GET /api/v1/admin/payments': () => jsonResponse([WAITING]) })
  renderPage(<AdminPaymentsPage />, '/admin/payments')

  const row = await screen.findByRole('listitem')

  expect(within(row).getByText(/500,347 toman/)).toBeInTheDocument()
  expect(within(row).getByText('buyer@example.com')).toBeInTheDocument()
  expect(within(row).getByText(/Card ending 4321/)).toBeInTheDocument()
  expect(within(row).getByText('Being checked')).toBeInTheDocument()
})

it('finds a payment by the amount the bank shows, even in Persian digits', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([]),
    'GET /api/v1/admin/payments?amount=5003470': () => jsonResponse([WAITING]),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')
  expect(await screen.findByText('No payments are waiting.')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText(/Find by amount/), { target: { value: '۵٬۰۰۳٬۴۷۰ ریال' } })
  fireEvent.click(screen.getByRole('button', { name: 'Find' }))

  expect(await screen.findByText('buyer@example.com')).toBeInTheDocument()
  expect(fetchMock.mock.calls.map(([url]) => url)).toContain('/api/v1/admin/payments?amount=5003470')
})

it('confirms a payment with the bank tracking number', async () => {
  let listed = 0
  const fetchMock = stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse(listed++ === 0 ? [WAITING] : []),
    'POST /api/v1/admin/payments/pay-1/confirm': () => jsonResponse({ ...WAITING, status: 'paid' }),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')
  const row = await screen.findByRole('listitem')

  fireEvent.change(within(row).getByLabelText('Bank tracking number (optional)'), {
    target: { value: ' 778899 ' },
  })
  fireEvent.click(within(row).getByRole('button', { name: 'Confirm' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Confirmed. The buyer was told by email.')
  expect(sentBody(fetchMock, 'POST /api/v1/admin/payments/pay-1/confirm')).toEqual({ reference: '778899' })
  expect(await screen.findByText('No payments are waiting.')).toBeInTheDocument()
})

it('turns down a payment that did not arrive', async () => {
  stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([WAITING]),
    'POST /api/v1/admin/payments/pay-1/reject': () => jsonResponse({ ...WAITING, status: 'failed' }),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')

  fireEvent.click(await screen.findByRole('button', { name: 'Turn down' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Turned down.')
})

it('says when a payment was already handled', async () => {
  stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([WAITING]),
    'POST /api/v1/admin/payments/pay-1/confirm': () => jsonResponse({ detail: 'x' }, 409),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')

  fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('This payment is no longer waiting.')
})

const PAID: AdminPayment = {
  ...WAITING,
  id: 'pay-2',
  status: 'paid',
  paid_at: '2026-12-06T09:00:00Z',
}

it('shows the payments of another status, and says when there are none', async () => {
  stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([]),
    'GET /api/v1/admin/payments?status=paid': () => jsonResponse([PAID]),
    'GET /api/v1/admin/payments?status=failed': () => jsonResponse([]),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')
  expect(await screen.findByText('No payments are waiting.')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'paid' } })
  const row = await screen.findByRole('listitem')
  expect(within(row).getByRole('button', { name: 'Refund' })).toBeInTheDocument()
  expect(within(row).queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'failed' } })
  expect(await screen.findByText('No payments with this status.')).toBeInTheDocument()
})

it('records a refund only after asking, with its reason', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([]),
    'GET /api/v1/admin/payments?status=paid': () => jsonResponse([PAID]),
    'POST /api/v1/admin/payments/pay-2/refund': () => jsonResponse({ ...PAID, status: 'refunded' }),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')
  await screen.findByText('No payments are waiting.')
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'paid' } })
  const row = await screen.findByRole('listitem')

  fireEvent.change(within(row).getByLabelText('Why (for the log)'), {
    target: { value: ' Bought twice ' },
  })
  fireEvent.click(within(row).getByRole('button', { name: 'Refund' }))
  expect(within(row).getByText(/Give the money back through the bank first/)).toBeInTheDocument()
  fireEvent.click(within(row).getAllByRole('button', { name: 'Refund' })[0] as HTMLElement)

  expect(await screen.findByText('The payment is marked refunded.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/admin/payments/pay-2/refund')).toEqual({
    reason: 'Bought twice',
  })
})

it('explains a refused refund', async () => {
  stubApi({
    'GET /api/v1/admin/payments': () => jsonResponse([]),
    'GET /api/v1/admin/payments?status=paid': () => jsonResponse([PAID]),
    'POST /api/v1/admin/payments/pay-2/refund': () =>
      jsonResponse({ detail: 'Only a paid payment can be refunded.' }, 409),
  })
  renderPage(<AdminPaymentsPage />, '/admin/payments')
  await screen.findByText('No payments are waiting.')
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: 'paid' } })
  const row = await screen.findByRole('listitem')

  fireEvent.click(within(row).getByRole('button', { name: 'Refund' }))
  fireEvent.click(within(row).getAllByRole('button', { name: 'Refund' })[0] as HTMLElement)

  expect(await within(row).findByRole('alert')).toHaveTextContent('cannot be done in its current state')
})
