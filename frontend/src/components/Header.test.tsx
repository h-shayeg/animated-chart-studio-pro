import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import { USER, jsonResponse, sentBody, stubApi } from '../test-utils'
import { Header } from './Header'

function renderHeader() {
  return render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('offers to sign in or up when nobody is signed in', () => {
  stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  renderHeader()

  expect(screen.getByRole('link', { name: 'Plans' })).toHaveAttribute('href', '/pricing')
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
  expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
})

it('links to the projects of a signed-in user only', () => {
  stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  const { unmount } = renderHeader()

  expect(screen.getByRole('link', { name: 'My projects' })).toHaveAttribute('href', '/projects')
  unmount()
  useAuthStore.setState({ user: null, status: 'anonymous' })
  renderHeader()
  expect(screen.queryByRole('link', { name: 'My projects' })).not.toBeInTheDocument()
})

it('shows nothing about accounts before it is known who is signed in', () => {
  stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  useAuthStore.setState({ user: null, status: 'unknown' })
  renderHeader()

  expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
})

it('shows the name of the signed-in user, or the email address without a name', () => {
  stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  const { rerender } = renderHeader()

  expect(screen.getByRole('link', { name: 'Hadi' })).toHaveAttribute('href', '/account')

  useAuthStore.setState({ user: { ...USER, display_name: null } })
  rerender(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: 'hadi@example.com' })).toBeInTheDocument()
})

it('signs out', async () => {
  stubApi({
    'GET /health': () => jsonResponse({ status: 'ok' }),
    'POST /api/v1/auth/logout': () => jsonResponse(null, 204),
  })
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  renderHeader()

  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

  expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
})

it('changes the language of emails along with the page once signed in', async () => {
  const fetchMock = stubApi({
    'GET /health': () => jsonResponse({ status: 'ok' }),
    'PATCH /api/v1/auth/me': () => jsonResponse({ ...USER, locale: 'fa' }),
  })
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  renderHeader()

  fireEvent.click(screen.getByRole('button', { name: 'فارسی' }))

  await waitFor(() => expect(useAuthStore.getState().user?.locale).toBe('fa'))
  expect(sentBody(fetchMock, 'PATCH /api/v1/auth/me')).toEqual({ locale: 'fa' })
})

it('changes only the page language when nobody is signed in', () => {
  const fetchMock = stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  renderHeader()

  fireEvent.click(screen.getByRole('button', { name: 'فارسی' }))

  expect(document.documentElement.dir).toBe('rtl')
  expect(fetchMock.mock.calls.every(([url]) => url === '/health')).toBe(true)
})

it('shows the admin page to admins only', () => {
  stubApi({ 'GET /health': () => jsonResponse({ status: 'ok' }) })
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
  const { unmount } = renderHeader()

  expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin/payments')

  unmount()
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  renderHeader()
  expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
})
