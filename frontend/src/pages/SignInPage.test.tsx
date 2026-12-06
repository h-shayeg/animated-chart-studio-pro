import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, stubApi } from '../test-utils'
import { SignInPage } from './SignInPage'

beforeEach(() => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function fillIn(password = 'correct horse battery') {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hadi@example.com' } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
}

it('signs in and goes where the user was headed', async () => {
  stubApi({ 'POST /api/v1/auth/login': () => jsonResponse(USER) })
  renderPage(<SignInPage />, '/signin?next=/account')

  fillIn()

  expect(await screen.findByTestId('location')).toHaveTextContent('/account')
  expect(useAuthStore.getState().user).toEqual(USER)
})

it('goes home when the next address is another site', async () => {
  stubApi({ 'POST /api/v1/auth/login': () => jsonResponse(USER) })
  renderPage(<SignInPage />, '/signin?next=https://evil.example')

  fillIn()

  expect(await screen.findByTestId('location')).toHaveTextContent(/^\/$/)
})

it('says when the email address or the password is wrong', async () => {
  stubApi({ 'POST /api/v1/auth/login': () => jsonResponse({ detail: 'wrong' }, 401) })
  renderPage(<SignInPage />, '/signin')

  fillIn('not the password')

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The email address or the password is wrong.',
  )
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
})

it('links to the forgotten password and sign-up pages', () => {
  renderPage(<SignInPage />, '/signin')

  expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute(
    'href',
    '/forgot-password',
  )
  expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
})
