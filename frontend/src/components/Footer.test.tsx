import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'

import { Footer } from './Footer'

it('links to the terms, privacy and refund pages and to the contact page', () => {
  render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  )

  const links = within(screen.getByRole('navigation', { name: 'About the site' }))
  expect(links.getByRole('link', { name: 'Terms of use' })).toHaveAttribute('href', '/terms')
  expect(links.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
  expect(links.getByRole('link', { name: 'Refunds' })).toHaveAttribute('href', '/refunds')
  expect(links.getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact')
})
