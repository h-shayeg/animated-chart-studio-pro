import { screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, stubApi } from '../test-utils'
import { VerifyEmailPage } from './VerifyEmailPage'

const TOKEN = 'a-long-random-token-from-the-email'

beforeEach(() => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('confirms the address once, even when React runs the effect twice', async () => {
  const fetchMock = stubApi({
    'POST /api/v1/auth/verify-email': () => jsonResponse({ ...USER, email_verified: true }),
  })
  renderPage(
    <StrictMode>
      <VerifyEmailPage />
    </StrictMode>,
    `/verify-email?token=${TOKEN}`,
  )

  expect(await screen.findByRole('status')).toHaveTextContent('Your email address is confirmed.')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  // The signed-in user is the one confirmed, so the page shows it as confirmed at once.
  expect(useAuthStore.getState().user?.email_verified).toBe(true)
})

it('leaves another signed-in user as it is', async () => {
  stubApi({
    'POST /api/v1/auth/verify-email': () =>
      jsonResponse({ ...USER, id: 'someone-else', email_verified: true }),
  })
  renderPage(<VerifyEmailPage />, `/verify-email?token=${TOKEN}`)

  await screen.findByRole('status')

  expect(useAuthStore.getState().user?.email_verified).toBe(false)
})

it('says when the link has been used or has run out', async () => {
  stubApi({ 'POST /api/v1/auth/verify-email': () => jsonResponse({ detail: 'x' }, 400) })
  renderPage(<VerifyEmailPage />, `/verify-email?token=${TOKEN}`)

  expect(await screen.findByRole('alert')).toHaveTextContent('This link is not valid')
})

it('says when the link has no token', () => {
  const fetchMock = stubApi({})
  renderPage(<VerifyEmailPage />, '/verify-email')

  expect(screen.getByRole('alert')).toHaveTextContent('This link is not complete.')
  expect(fetchMock).not.toHaveBeenCalled()
})
