import { fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { ForgotPasswordPage } from './ForgotPasswordPage'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('sends the link and says so, whether or not the address has an account', async () => {
  const fetchMock = stubApi({
    'POST /api/v1/auth/password/forgot': () => jsonResponse({ detail: 'on its way' }, 202),
  })
  renderPage(<ForgotPasswordPage />, '/forgot-password')

  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hadi@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send the link' }))

  expect(await screen.findByRole('status')).toHaveTextContent('a link to choose a new password')
  expect(sentBody(fetchMock, 'POST /api/v1/auth/password/forgot')).toEqual({
    email: 'hadi@example.com',
  })
})

it('says when too many links were asked for', async () => {
  stubApi({ 'POST /api/v1/auth/password/forgot': () => jsonResponse({ detail: 'x' }, 429) })
  renderPage(<ForgotPasswordPage />, '/forgot-password')

  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'hadi@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send the link' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts')
})
