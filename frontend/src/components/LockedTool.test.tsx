import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, expect, it } from 'vitest'

import { useAuthStore } from '../auth/store'
import { USER } from '../test-utils'
import { LockedTool } from './LockedTool'

function renderLocked() {
  return render(
    <MemoryRouter>
      <LockedTool tab="raman" />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useAuthStore.setState({ user: null, status: 'anonymous' })
})

it('asks someone without an account to sign in or make one', () => {
  renderLocked()

  expect(screen.getByRole('heading')).toHaveTextContent('Raman spectroscopy needs a paid plan')
  expect(screen.getByRole('link', { name: 'Make an account' })).toHaveAttribute('href', '/signup')
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin')
  expect(screen.getByRole('link', { name: 'See the plans' })).toHaveAttribute('href', '/pricing')
})

it('offers the plans to someone who is signed in', () => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  renderLocked()

  expect(screen.getByText(/Your plan does not include this analysis/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'See the plans' })).toHaveAttribute('href', '/pricing')
  expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
})
