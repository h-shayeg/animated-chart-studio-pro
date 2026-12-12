import { screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import i18n, { applyLanguage } from '../i18n'
import type { SiteInfo } from '../site/api'
import { jsonResponse, renderPage, stubApi } from '../test-utils'
import { ContactPage, LegalPage } from './LegalPage'

const SITE: SiteInfo = {
  seller: {
    name: 'Example Co.',
    email: 'hello@example.ir',
    phone: '021 1234 5678',
    address: 'Tehran, Iran',
  },
  refund_days: 7,
}

const NO_SELLER: SiteInfo = {
  seller: { name: null, email: null, phone: null, address: null },
  refund_days: 14,
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('shows the terms with the seller, the refund period and how to get in touch', async () => {
  stubApi({ 'GET /api/v1/site': () => jsonResponse(SITE) })
  renderPage(<LegalPage page="terms" />, '/terms')

  expect(await screen.findByRole('heading', { level: 1, name: 'Terms of use' })).toBeInTheDocument()
  expect(screen.getByText(/agreement between you and Example Co\., who runs/)).toBeInTheDocument()
  expect(screen.getByText(/refunded in full within 7 days/)).toBeInTheDocument()
  expect(screen.getByText('Last updated: 12/12/2026')).toBeInTheDocument()

  const contact = screen.getByRole('region', { name: 'Contact' })
  expect(within(contact).getByRole('link', { name: 'hello@example.ir' })).toHaveAttribute(
    'href',
    'mailto:hello@example.ir',
  )
  expect(within(contact).getByRole('link', { name: '021 1234 5678' })).toHaveAttribute(
    'href',
    'tel:02112345678',
  )
  expect(within(contact).getByText('Tehran, Iran')).toBeInTheDocument()

  const others = screen.getByRole('navigation', { name: 'See also' })
  expect(within(others).getByRole('link', { name: 'Privacy policy' })).toHaveAttribute(
    'href',
    '/privacy',
  )
  expect(within(others).getByRole('link', { name: 'Refund policy' })).toHaveAttribute(
    'href',
    '/refunds',
  )
  expect(within(others).queryByRole('link', { name: 'Terms of use' })).not.toBeInTheDocument()
})

it('shows the refund policy in Persian, with the period in Persian digits', async () => {
  await i18n.changeLanguage('fa')
  stubApi({ 'GET /api/v1/site': () => jsonResponse(SITE) })
  renderPage(<LegalPage page="refunds" />, '/refunds')

  expect(
    await screen.findByRole('heading', { level: 1, name: 'سیاست برگشت پول' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'تا ۷ روز پس از خرید' })).toBeInTheDocument()
  expect(screen.getByText(/Example Co\. خریدهای/)).toBeInTheDocument()
})

it('uses a general name, and says the details are not set, while the seller is not set', async () => {
  stubApi({ 'GET /api/v1/site': () => jsonResponse(NO_SELLER) })
  renderPage(<LegalPage page="privacy" />, '/privacy')

  expect(
    await screen.findByText(/what the seller of this site keeps about you/),
  ).toBeInTheDocument()
  expect(screen.getByText('The contact details have not been set yet.')).toBeInTheDocument()
})

it('says when the page cannot be loaded', async () => {
  stubApi({ 'GET /api/v1/site': () => jsonResponse({ detail: 'down' }, 503) })
  renderPage(<LegalPage page="refunds" />, '/refunds')

  expect(await screen.findByText(/This page could not be loaded/)).toBeInTheDocument()
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
})

it('shows only the contact details that are set on the contact page', async () => {
  stubApi({
    'GET /api/v1/site': () =>
      jsonResponse({ ...SITE, seller: { ...SITE.seller, phone: null, address: null } }),
  })
  renderPage(<ContactPage />, '/contact')

  expect(await screen.findByText('Example Co.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'hello@example.ir' })).toBeInTheDocument()
  expect(screen.queryByText('Phone')).not.toBeInTheDocument()
  expect(screen.queryByText('Address')).not.toBeInTheDocument()
})
