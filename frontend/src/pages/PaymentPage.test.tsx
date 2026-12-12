import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAccessStore } from '../access/store'
import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import type { Payment } from '../payments/api'
import { TestLocation } from '../test-location'
import { USER, jsonResponse, sentBody, stubApi } from '../test-utils'
import { POLL_MS, PaymentPage } from './PaymentPage'

const WAITING: Payment = {
  id: 'pay-1',
  status: 'pending',
  amount: 5_003_470,
  currency: 'IRR',
  plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
  period_days: 30,
  created_at: '2026-12-06T08:00:00Z',
  expires_at: '2026-12-07T08:00:00Z',
  claimed_at: null,
  paid_at: null,
  card: { number: '6037991234567890', holder: 'Hadi Shayeg', bank: 'Melli' },
}

function renderPayment() {
  return render(
    <MemoryRouter initialEntries={['/payments/pay-1']}>
      <Routes>
        <Route path="/payments/:id" element={<PaymentPage />} />
        <Route path="*" element={<TestLocation />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, email_verified: true }, status: 'signed-in' })
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('sends someone who is not signed in to sign in first', () => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
  renderPayment()

  expect(screen.getByTestId('location')).toHaveTextContent('/signin?next=/payments/pay-1')
})

it('shows the exact amount, the card and the steps', async () => {
  stubApi({ 'GET /api/v1/payments/pay-1': () => jsonResponse(WAITING) })
  renderPayment()

  expect(await screen.findByTestId('amount-toman')).toHaveTextContent('500,347 toman')
  expect(screen.getByText('5,003,470 rials')).toBeInTheDocument()
  expect(screen.getByText('6037 9912 3456 7890')).toBeInTheDocument()
  expect(screen.getByText('Hadi Shayeg')).toBeInTheDocument()
  expect(screen.getByText('Melli')).toBeInTheDocument()
  expect(screen.getByText(/This amount is held for you until/)).toBeInTheDocument()
  expect(screen.getByText('Waiting for payment')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Read the refund policy' })).toHaveAttribute(
    'href',
    '/refunds',
  )
})

it('shows the amount in Persian digits and tomans', async () => {
  await i18n.changeLanguage('fa')
  stubApi({ 'GET /api/v1/payments/pay-1': () => jsonResponse(WAITING) })
  renderPayment()

  expect(await screen.findByTestId('amount-toman')).toHaveTextContent('۵۰۰٬۳۴۷ تومان')
})

it('copies the card number', async () => {
  const writeText = vi.fn(() => Promise.resolve())
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
  stubApi({ 'GET /api/v1/payments/pay-1': () => jsonResponse(WAITING) })
  renderPayment()

  fireEvent.click(await screen.findByRole('button', { name: 'Copy: Card number' }))

  expect(writeText).toHaveBeenCalledWith('6037991234567890')
  expect(await screen.findByText('Copied')).toBeInTheDocument()
})

it('tells the shop the money is sent, with the last digits of the card', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/payments/pay-1': () => jsonResponse(WAITING),
    'POST /api/v1/payments/pay-1/claim': () =>
      jsonResponse({ ...WAITING, claimed_at: '2026-12-06T08:10:00Z' }),
  })
  renderPayment()

  fireEvent.change(await screen.findByLabelText('Last four digits of your card (optional)'), {
    target: { value: '43a21' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'I have paid' }))

  expect(await screen.findByText(/We are checking your payment/)).toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/payments/pay-1/claim')).toEqual({ sender_card_last4: '4321' })
  expect(screen.getByText('Being checked')).toBeInTheDocument()
})

it('cancels the payment', async () => {
  stubApi({
    'GET /api/v1/payments/pay-1': () => jsonResponse(WAITING),
    'POST /api/v1/payments/pay-1/cancel': () =>
      jsonResponse({ ...WAITING, status: 'canceled', card: null }),
  })
  renderPayment()

  fireEvent.click(await screen.findByRole('button', { name: 'Cancel this payment' }))

  expect(await screen.findByText('This payment was cancelled.')).toBeInTheDocument()
  expect(screen.queryByText('6037 9912 3456 7890')).not.toBeInTheDocument()
})

it('looks again while waiting and shows the confirmation when it comes', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const paid = { ...WAITING, status: 'paid', card: null, paid_at: '2026-12-06T09:00:00Z' }
  let calls = 0
  stubApi({
    'GET /api/v1/payments/pay-1': () => jsonResponse(calls++ === 0 ? WAITING : paid),
    'GET /api/v1/access': () => jsonResponse({ plan: null, ends_at: null, features: ['raman'] }),
  })
  renderPayment()
  await screen.findByText('Waiting for payment')

  await act(() => vi.advanceTimersByTimeAsync(POLL_MS))

  expect(await screen.findByText('Your payment is confirmed. The Professional plan is active.')).toBeInTheDocument()
  // What the user may use is asked again, so Raman opens at once.
  await vi.waitFor(() => expect(useAccessStore.getState().access?.features).toEqual(['raman']))
})

it('explains a payment whose time ran out', async () => {
  stubApi({
    'GET /api/v1/payments/pay-1': () => jsonResponse({ ...WAITING, status: 'expired', card: null }),
  })
  renderPayment()

  expect(await screen.findByText(/The time for this amount ran out/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to the plans' })).toHaveAttribute('href', '/pricing')
})

it('says when the payment cannot be found', async () => {
  stubApi({ 'GET /api/v1/payments/pay-1': () => jsonResponse({ detail: 'no' }, 404) })
  renderPayment()

  expect(await screen.findByRole('alert')).toHaveTextContent('This payment could not be found.')
})
