import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { ResetPasswordPage } from './ResetPasswordPage'

const TOKEN = 'a-long-random-token-from-the-email'

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function choose(password: string, repeat: string) {
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: password } })
  fireEvent.change(screen.getByLabelText('Repeat the new password'), { target: { value: repeat } })
  fireEvent.click(screen.getByRole('button', { name: 'Save the new password' }))
}

it('saves the new password and signs this browser out', async () => {
  const fetchMock = stubApi({ 'POST /api/v1/auth/password/reset': () => jsonResponse(null, 204) })
  renderPage(<ResetPasswordPage />, `/reset-password?token=${TOKEN}`)

  choose('a brand new passphrase', 'a brand new passphrase')

  expect(await screen.findByRole('status')).toHaveTextContent('Your password is changed.')
  expect(sentBody(fetchMock, 'POST /api/v1/auth/password/reset')).toEqual({
    token: TOKEN,
    new_password: 'a brand new passphrase',
  })
  expect(useAuthStore.getState().status).toBe('anonymous')
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
})

it('checks that the two passwords are the same before sending anything', () => {
  const fetchMock = stubApi({})
  renderPage(<ResetPasswordPage />, `/reset-password?token=${TOKEN}`)

  choose('a brand new passphrase', 'a brand new passfrase')

  expect(screen.getByRole('alert')).toHaveTextContent('The two passwords are not the same.')
  expect(fetchMock).not.toHaveBeenCalled()
})

it('says when the link has been used or has run out', async () => {
  stubApi({ 'POST /api/v1/auth/password/reset': () => jsonResponse({ detail: 'x' }, 400) })
  renderPage(<ResetPasswordPage />, `/reset-password?token=${TOKEN}`)

  choose('a brand new passphrase', 'a brand new passphrase')

  expect(await screen.findByRole('alert')).toHaveTextContent('This link is not valid')
})

it('says when the link has no token', () => {
  renderPage(<ResetPasswordPage />, '/reset-password')

  expect(screen.getByRole('alert')).toHaveTextContent('This link is not complete.')
  expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
})
