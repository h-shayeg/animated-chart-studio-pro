import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { SignUpPage } from './SignUpPage'

beforeEach(() => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

function fillIn(labels: { name: string; email: string; password: string; submit: string }) {
  fireEvent.change(screen.getByLabelText(labels.name), { target: { value: '  Hadi  ' } })
  fireEvent.change(screen.getByLabelText(labels.email), { target: { value: 'hadi@example.com' } })
  fireEvent.change(screen.getByLabelText(labels.password), {
    target: { value: 'correct horse battery' },
  })
  fireEvent.click(screen.getByRole('button', { name: labels.submit }))
}

const ENGLISH = { name: 'Name (optional)', email: 'Email', password: 'Password', submit: 'Sign up' }

it('makes the account in the language of the page and opens the account page', async () => {
  await i18n.changeLanguage('fa')
  const fetchMock = stubApi({ 'POST /api/v1/auth/register': () => jsonResponse(USER, 201) })
  renderPage(<SignUpPage />, '/signup')

  fillIn({ name: 'نام (اختیاری)', email: 'ایمیل', password: 'رمز', submit: 'ثبت‌نام' })

  expect(await screen.findByTestId('location')).toHaveTextContent('/account?welcome=1')
  expect(sentBody(fetchMock, 'POST /api/v1/auth/register')).toEqual({
    email: 'hadi@example.com',
    password: 'correct horse battery',
    display_name: 'Hadi',
    locale: 'fa',
  })
})

it('says when the address already has an account', async () => {
  stubApi({ 'POST /api/v1/auth/register': () => jsonResponse({ detail: 'taken' }, 409) })
  renderPage(<SignUpPage />, '/signup')

  fillIn(ENGLISH)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'An account with this email address already exists.',
  )
})

it('asks for a password of at least 8 characters', () => {
  renderPage(<SignUpPage />, '/signup')

  expect(screen.getByLabelText('Password')).toHaveAttribute('minlength', '8')
  expect(screen.getByText(/At least 8 characters/)).toBeInTheDocument()
})

it('says that signing up accepts the terms and the privacy policy, with links to both', () => {
  renderPage(<SignUpPage />, '/signup')

  expect(screen.getByText(/By creating an account you accept the/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/terms')
  expect(screen.getByRole('link', { name: 'privacy policy' })).toHaveAttribute('href', '/privacy')
})
