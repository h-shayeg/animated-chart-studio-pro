import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { PlanCatalog } from '../access/api'
import { useAccessStore } from '../access/store'
import i18n, { applyLanguage } from '../i18n'
import { jsonResponse, renderPage, stubApi } from '../test-utils'
import { PricingPage } from './PricingPage'

const CATALOG: PlanCatalog = {
  plans: [
    {
      code: 'free',
      name_en: 'Free',
      name_fa: 'رایگان',
      features: ['chart', 'xrd'],
      prices: [],
      max_projects: 3,
      max_storage_mb: 50,
    },
    {
      code: 'pro',
      name_en: 'Professional',
      name_fa: 'حرفه‌ای',
      features: ['chart', 'xrd', 'raman', 'ftir'],
      prices: [],
      max_projects: null,
      max_storage_mb: 2048,
    },
  ],
  features: [
    { code: 'chart', name_en: 'Animated charts', name_fa: 'نمودارهای متحرک' },
    { code: 'xrd', name_en: 'X-ray diffraction (XRD)', name_fa: 'پراش پرتو ایکس (XRD)' },
    { code: 'raman', name_en: 'Raman spectroscopy', name_fa: 'طیف‌سنجی رامان' },
    { code: 'ftir', name_en: 'Infrared spectroscopy (FTIR)', name_fa: 'طیف‌سنجی فروسرخ (FTIR)' },
  ],
}

beforeEach(() => {
  useAccessStore.setState({ access: null, status: 'unknown' })
})

afterEach(async () => {
  vi.unstubAllGlobals()
  await i18n.changeLanguage('en')
  applyLanguage('en')
})

it('lists each plan with what it includes and its limits', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(CATALOG) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'Professional' })
  const free = screen.getByRole('article', { name: 'Free' })

  expect(within(pro).getByText('Raman spectroscopy')).toBeInTheDocument()
  expect(within(free).queryByText('Raman spectroscopy')).not.toBeInTheDocument()
  expect(within(free).getByText('Saved projects: up to 3')).toBeInTheDocument()
  expect(within(pro).getByText('Saved projects: no limit')).toBeInTheDocument()
  expect(within(pro).getByText('Storage: 2 GB')).toBeInTheDocument()
  expect(within(free).getByRole('link', { name: 'Start for free' })).toHaveAttribute('href', '/')
})

it('says that prices come soon, and that buying is not open yet', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(CATALOG) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'Professional' })

  expect(within(pro).getByText('Prices will be announced soon.')).toBeInTheDocument()
  expect(within(pro).getByRole('button', { name: 'Buy' })).toBeDisabled()
})

it('shows the prices in tomans and Persian, and marks the plan the user has', async () => {
  await i18n.changeLanguage('fa')
  useAccessStore.setState({
    access: { plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' }, ends_at: null, features: [] },
    status: 'ready',
  })
  const priced = structuredClone(CATALOG)
  priced.plans[1]!.prices = [
    { id: 'p30', period_days: 30, amount: 5_000_000, currency: 'IRR' },
    { id: 'p365', period_days: 365, amount: 40_000_000, currency: 'IRR' },
  ]
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(priced) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'حرفه‌ای' })

  expect(within(pro).getByText('۵۰۰٬۰۰۰ تومان برای ۱ ماه')).toBeInTheDocument()
  expect(within(pro).getByText('۴٬۰۰۰٬۰۰۰ تومان برای ۱ سال')).toBeInTheDocument()
  expect(within(pro).getByText('پلن شما')).toBeInTheDocument()
  expect(within(pro).getByText('طیف‌سنجی رامان')).toBeInTheDocument()
})

it('says when the plans cannot be loaded', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse({ detail: 'down' }, 500) })
  renderPage(<PricingPage />, '/pricing')

  expect(await screen.findByRole('alert')).toHaveTextContent('The plans could not be loaded.')
})

it('marks the tools that are not built yet as coming soon', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(CATALOG) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'Professional' })

  expect(within(pro).getByText('Infrared spectroscopy (FTIR)')).toHaveTextContent(
    'Infrared spectroscopy (FTIR)coming soon',
  )
  expect(within(pro).getByText('Raman spectroscopy')).not.toHaveTextContent('coming soon')
})
