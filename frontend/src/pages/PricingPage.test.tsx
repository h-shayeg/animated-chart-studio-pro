import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { PlanCatalog } from '../access/api'
import { useAccessStore } from '../access/store'
import { useAuthStore } from '../auth/store'
import i18n, { applyLanguage } from '../i18n'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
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
      features: [
        'chart',
        'xrd',
        'raman',
        'ftir',
        'uvvis',
        'pl',
        'xps',
        'eds',
        'xas',
        'nmr',
        'ms',
        'thermal',
        'tpdr',
      ],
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
    { code: 'uvvis', name_en: 'UV-Vis spectroscopy', name_fa: 'طیف‌سنجی UV-Vis' },
    { code: 'pl', name_en: 'Photoluminescence (PL)', name_fa: 'فوتولومینسانس (PL)' },
    {
      code: 'xps',
      name_en: 'X-ray photoelectron spectroscopy (XPS)',
      name_fa: 'طیف‌سنجی فوتوالکترون پرتو ایکس (XPS)',
    },
    {
      code: 'eds',
      name_en: 'Energy-dispersive spectroscopy (EDS)',
      name_fa: 'طیف‌سنجی پراکندگی انرژی (EDS)',
    },
    {
      code: 'xas',
      name_en: 'X-ray absorption spectroscopy (XAS)',
      name_fa: 'طیف‌سنجی جذب پرتو ایکس (XAS)',
    },
    {
      code: 'nmr',
      name_en: 'Nuclear magnetic resonance (NMR)',
      name_fa: 'تشدید مغناطیسی هسته (NMR)',
    },
    { code: 'ms', name_en: 'Mass spectrometry', name_fa: 'طیف جرمی' },
    { code: 'thermal', name_en: 'Thermal analysis (TGA and DSC)', name_fa: 'تجزیه گرمایی' },
    {
      code: 'tpdr',
      name_en: 'Temperature-programmed desorption and reduction (TPD and TPR)',
      name_fa: 'واجذب و کاهش با دمای برنامه‌ریزی‌شده (TPD و TPR)',
    },
  ],
  payments_open: false,
  refund_days: 7,
}

beforeEach(() => {
  useAccessStore.setState({ access: null, status: 'unknown' })
  useAuthStore.setState({ user: null, status: 'anonymous' })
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
  expect(screen.getByText(/can be refunded in full within 7 days/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refunds')
})

it('says that prices come soon, and that buying is not open yet', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(CATALOG) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'Professional' })

  expect(within(pro).getByText('Prices will be announced soon.')).toBeInTheDocument()
  expect(within(pro).getByText('Online payment opens soon.')).toBeInTheDocument()
  expect(within(pro).queryByRole('button', { name: 'Buy' })).not.toBeInTheDocument()
})

it('shows the prices in tomans and Persian, and marks the plan the user has', async () => {
  await i18n.changeLanguage('fa')
  useAccessStore.setState({
    access: {
      plan: { code: 'pro', name_en: 'Professional', name_fa: 'حرفه‌ای' },
      ends_at: null,
      features: [],
    },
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
  expect(screen.getByText(/هر خرید تا ۷ روز/)).toBeInTheDocument()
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

  expect(
    within(pro).getByText('Temperature-programmed desorption and reduction (TPD and TPR)'),
  ).toHaveTextContent('Temperature-programmed desorption and reduction (TPD and TPR)coming soon')
  expect(within(pro).getByText('Thermal analysis (TGA and DSC)')).not.toHaveTextContent(
    'coming soon',
  )
})

function onSale(): PlanCatalog {
  const catalog = structuredClone(CATALOG)
  catalog.payments_open = true
  catalog.plans[1]!.prices = [{ id: 'p30', period_days: 30, amount: 5_000_000, currency: 'IRR' }]
  return catalog
}

it('asks someone without an account to sign in to buy', async () => {
  stubApi({ 'GET /api/v1/plans': () => jsonResponse(onSale()) })
  renderPage(<PricingPage />, '/pricing')

  const pro = await screen.findByRole('article', { name: 'Professional' })

  expect(within(pro).getByRole('link', { name: 'Sign in to buy' })).toHaveAttribute(
    'href',
    '/signin?next=/pricing',
  )
})

it('asks for a confirmed email address before buying', async () => {
  useAuthStore.setState({ user: USER, status: 'signed-in' })
  const fetchMock = stubApi({ 'GET /api/v1/plans': () => jsonResponse(onSale()) })
  renderPage(<PricingPage />, '/pricing')

  fireEvent.click(await screen.findByRole('button', { name: 'Buy' }))

  expect(screen.getByRole('alert')).toHaveTextContent('Confirm your email address before buying.')
  expect(screen.getByRole('link', { name: 'Go to your account' })).toHaveAttribute(
    'href',
    '/account',
  )
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/plans'])
})

it('opens a card transfer and goes to its page', async () => {
  useAuthStore.setState({ user: { ...USER, email_verified: true }, status: 'signed-in' })
  const fetchMock = stubApi({
    'GET /api/v1/plans': () => jsonResponse(onSale()),
    'POST /api/v1/payments': () => jsonResponse({ id: 'pay-1' }, 201),
  })
  renderPage(<PricingPage />, '/pricing')

  fireEvent.click(await screen.findByRole('button', { name: 'Buy' }))

  expect(await screen.findByTestId('location')).toHaveTextContent('/payments/pay-1')
  expect(sentBody(fetchMock, 'POST /api/v1/payments')).toEqual({ price_id: 'p30' })
})

it('says when three payments are already waiting', async () => {
  useAuthStore.setState({ user: { ...USER, email_verified: true }, status: 'signed-in' })
  stubApi({
    'GET /api/v1/plans': () => jsonResponse(onSale()),
    'POST /api/v1/payments': () => jsonResponse({ detail: 'You already have 3' }, 409),
  })
  renderPage(<PricingPage />, '/pricing')

  fireEvent.click(await screen.findByRole('button', { name: 'Buy' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'You already have three payments waiting.',
  )
})
