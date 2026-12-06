import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAccessStore } from '../access/store'
import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { AccountPage } from './AccountPage'

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  useAccessStore.setState({ access: null, status: 'unknown' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('sends someone who is not signed in to the sign-in page', () => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
  renderPage(<AccountPage />, '/account')

  expect(screen.getByTestId('location')).toHaveTextContent('/signin?next=/account')
})

it('waits while it is not known yet who is signed in', () => {
  useAuthStore.setState({ user: null, status: 'unknown' })
  renderPage(<AccountPage />, '/account')

  expect(screen.getByText('Please wait…')).toBeInTheDocument()
})

it('welcomes a new account and shows that its address is not confirmed', () => {
  renderPage(<AccountPage />, '/account?welcome=1')

  expect(screen.getByRole('status')).toHaveTextContent('Your account is ready.')
  expect(screen.getByText('hadi@example.com')).toBeInTheDocument()
  expect(screen.getByText('Not confirmed yet')).toBeInTheDocument()
})

it('sends the confirmation link again', async () => {
  stubApi({ 'POST /api/v1/auth/verify-email/resend': () => jsonResponse({ detail: 'ok' }, 202) })
  renderPage(<AccountPage />, '/account')

  fireEvent.click(screen.getByRole('button', { name: 'Send the link again' }))

  expect(await screen.findByText('A new link is on its way.')).toBeInTheDocument()
})

it('hides the button once the address is confirmed', () => {
  useAuthStore.setState({ user: { ...USER, email_verified: true }, status: 'signed-in' })
  renderPage(<AccountPage />, '/account')

  expect(screen.getByText('Confirmed')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Send the link again' })).not.toBeInTheDocument()
})

it('saves the name and the language of emails', async () => {
  const fetchMock = stubApi({
    'PATCH /api/v1/auth/me': () => jsonResponse({ ...USER, display_name: null, locale: 'fa' }),
  })
  renderPage(<AccountPage />, '/account')

  fireEvent.change(screen.getByLabelText('Name (optional)'), { target: { value: '   ' } })
  fireEvent.change(screen.getByLabelText('Language of emails'), { target: { value: 'fa' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('Saved.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'PATCH /api/v1/auth/me')).toEqual({ display_name: null, locale: 'fa' })
  expect(useAuthStore.getState().user?.locale).toBe('fa')
})

it('changes the password', async () => {
  const fetchMock = stubApi({ 'POST /api/v1/auth/password': () => jsonResponse(null, 204) })
  renderPage(<AccountPage />, '/account')

  fireEvent.change(screen.getByLabelText('Current password'), {
    target: { value: 'correct horse battery' },
  })
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'a brand new passphrase' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))

  expect(await screen.findByText(/Your password is changed/)).toBeInTheDocument()
  expect(sentBody(fetchMock, 'POST /api/v1/auth/password')).toEqual({
    current_password: 'correct horse battery',
    new_password: 'a brand new passphrase',
  })
  expect(screen.getByLabelText('Current password')).toHaveValue('')
})

it('says when the current password is wrong', async () => {
  stubApi({ 'POST /api/v1/auth/password': () => jsonResponse({ detail: 'x' }, 400) })
  renderPage(<AccountPage />, '/account')

  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'wrong' } })
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'a brand new passphrase' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('The current password is wrong.')
})

it('shows the new language of emails when it is changed elsewhere', () => {
  renderPage(<AccountPage />, '/account')
  expect(screen.getByLabelText('Language of emails')).toHaveValue('en')

  // The language button in the header changes the account while this page is open.
  act(() => useAuthStore.setState({ user: { ...USER, locale: 'fa' } }))

  expect(screen.getByLabelText('Language of emails')).toHaveValue('fa')
})

it('shows a message in the language the page is in now', async () => {
  stubApi({ 'POST /api/v1/auth/password': () => jsonResponse({ detail: 'x' }, 400) })
  renderPage(<AccountPage />, '/account')
  fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'wrong' } })
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'a brand new passphrase' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Change the password' }))
  await screen.findByRole('alert')

  await act(() => i18n.changeLanguage('fa'))

  expect(screen.getByRole('alert')).toHaveTextContent('رمز فعلی درست نیست.')
})

it('shows the free plan and links to the plans', () => {
  useAccessStore.setState({
    access: { plan: { code: 'free', name_en: 'Free', name_fa: 'رایگان' }, ends_at: null, features: [] },
    status: 'ready',
  })
  renderPage(<AccountPage />, '/account')

  expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument()
  expect(screen.getByText('Free')).toBeInTheDocument()
  expect(screen.getByText(/A paid plan opens every analysis tool/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See the plans' })).toHaveAttribute('href', '/pricing')
})

it('shows the room the saved work takes in the plan, with a link to the projects', async () => {
  useAccessStore.setState({
    access: { plan: { code: 'free', name_en: 'Free', name_fa: 'رایگان' }, ends_at: null, features: [] },
    status: 'ready',
  })
  stubApi({
    'GET /api/v1/usage': () =>
      jsonResponse({
        projects: 1,
        storage_bytes: 5 * 1024 * 1024,
        max_projects: 3,
        max_storage_bytes: 50 * 1024 * 1024,
      }),
  })
  renderPage(<AccountPage />, '/account')

  expect(await screen.findByRole('meter', { name: 'Projects: 1 of 3' })).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Storage: 5 MB of 50 MB' })).toHaveAttribute(
    'aria-valuenow',
    '10',
  )
  expect(screen.getByRole('link', { name: 'My projects' })).toHaveAttribute('href', '/projects')
})

it('shows until when a paid plan is paid for', () => {
  useAccessStore.setState({
    access: {
      plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
      ends_at: '2027-01-05T08:00:00Z',
      features: [],
    },
    status: 'ready',
  })
  renderPage(<AccountPage />, '/account')

  expect(screen.getByText('Professional')).toBeInTheDocument()
  expect(screen.getByText('Paid until 05/01/2027')).toBeInTheDocument()
})

it('lists the payments, with a link to each', async () => {
  stubApi({
    'GET /api/v1/payments': () =>
      jsonResponse([
        {
          id: 'pay-1',
          status: 'paid',
          amount: 5_003_470,
          currency: 'IRR',
          plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
          period_days: 30,
          created_at: '2026-12-06T08:00:00Z',
          expires_at: null,
          claimed_at: null,
          paid_at: '2026-12-06T09:00:00Z',
          card: null,
        },
      ]),
  })
  renderPage(<AccountPage />, '/account')

  expect(await screen.findByText(/Professional · 500,347 toman/)).toBeInTheDocument()
  expect(screen.getByText('Paid')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/payments/pay-1')
})
