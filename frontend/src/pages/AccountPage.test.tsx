import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { AccountPage } from './AccountPage'

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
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
