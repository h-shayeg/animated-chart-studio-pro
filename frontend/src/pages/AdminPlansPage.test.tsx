import { fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import type { AdminPlan } from '../admin/api'
import { useAuthStore } from '../auth/store'
import { USER, jsonResponse, renderPage, sentBody, stubApi } from '../test-utils'
import { AdminPlansPage } from './AdminPlansPage'

const FREE: AdminPlan = {
  code: 'free',
  name_en: 'Free',
  name_fa: 'رایگان',
  is_public: true,
  is_active: true,
  max_projects: 3,
  max_storage_mb: 50,
  features: ['chart', 'xrd'],
  prices: [],
}
const PRO: AdminPlan = {
  code: 'pro',
  name_en: 'Professional',
  name_fa: 'حرفه‌ای',
  is_public: false,
  is_active: true,
  max_projects: null,
  max_storage_mb: null,
  features: ['chart', 'raman', 'xrd'],
  prices: [{ period_days: 30, amount: 5_000_000, toman: 500_000, is_active: true }],
}

beforeEach(() => {
  useAuthStore.setState({ user: { ...USER, role: 'admin' }, status: 'signed-in' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function proCard() {
  return screen.getByRole('heading', { name: 'Professional' }).closest('section') as HTMLElement
}

it('lists each plan with its limits, features and prices', async () => {
  stubApi({ 'GET /api/v1/admin/plans': () => jsonResponse([FREE, PRO]) })
  renderPage(<AdminPlansPage />, '/admin/plans')

  expect(await screen.findByText('Limits: 3 projects · 50 MB of storage')).toBeInTheDocument()
  expect(screen.getByText('Limits: any number of projects · unlimited storage')).toBeInTheDocument()
  expect(within(proCard()).getByText('not on the pricing page')).toBeInTheDocument()
  expect(within(proCard()).getByLabelText('Price (toman): 1 month')).toHaveValue('500000')
  expect(within(proCard()).getByRole('button', { name: 'Save' })).toBeDisabled()
  const free = screen.getByRole('heading', { name: 'Free' }).closest('section') as HTMLElement
  expect(within(free).queryByText('Add a price')).not.toBeInTheDocument()
})

it('changes a price, typed with Persian digits', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/plans': () => jsonResponse([FREE, PRO]),
    'PUT /api/v1/admin/plans/pro/prices/30': () =>
      jsonResponse({
        ...PRO,
        prices: [{ period_days: 30, amount: 4_500_000, toman: 450_000, is_active: true }],
      }),
  })
  renderPage(<AdminPlansPage />, '/admin/plans')

  fireEvent.change(await screen.findByLabelText('Price (toman): 1 month'), {
    target: { value: '۴۵۰٬۰۰۰' },
  })
  fireEvent.click(within(proCard()).getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('The price is saved.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'PUT /api/v1/admin/plans/pro/prices/30')).toEqual({ toman: 450000 })
  expect(screen.getByLabelText('Price (toman): 1 month')).toHaveValue('450000')
})

it('adds a price and takes one off sale', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/plans': () => jsonResponse([FREE, PRO]),
    'PUT /api/v1/admin/plans/pro/prices/365': () => jsonResponse(PRO),
    'DELETE /api/v1/admin/plans/pro/prices/30': () =>
      jsonResponse({ ...PRO, prices: [{ ...PRO.prices[0], is_active: false }] }),
  })
  renderPage(<AdminPlansPage />, '/admin/plans')

  const card = await screen
    .findByText('Add a price')
    .then((node) => node.closest('form') as HTMLElement)
  fireEvent.change(within(card).getByLabelText('Days'), { target: { value: '365' } })
  fireEvent.change(within(card).getByLabelText('Toman'), { target: { value: '4,500,000' } })
  fireEvent.click(within(card).getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('The price is saved.')).toBeInTheDocument()
  expect(sentBody(fetchMock, 'PUT /api/v1/admin/plans/pro/prices/365')).toEqual({
    toman: 4_500_000,
  })
  expect(within(card).getByLabelText('Days')).toHaveValue('')

  fireEvent.click(within(proCard()).getByRole('button', { name: 'Take off sale' }))
  fireEvent.click(
    within(proCard()).getAllByRole('button', { name: 'Take off sale' })[0] as HTMLElement,
  )
  expect(await screen.findByText('The price is taken off sale.')).toBeInTheDocument()
  expect(within(proCard()).getByText(/off sale/)).toBeInTheDocument()
})

it('keeps what was typed when a price is refused', async () => {
  stubApi({
    'GET /api/v1/admin/plans': () => jsonResponse([FREE, PRO]),
    'PUT /api/v1/admin/plans/pro/prices/9999': () =>
      jsonResponse({ detail: [{ msg: 'too long' }] }, 422),
  })
  renderPage(<AdminPlansPage />, '/admin/plans')

  const card = await screen
    .findByText('Add a price')
    .then((node) => node.closest('form') as HTMLElement)
  fireEvent.change(within(card).getByLabelText('Days'), { target: { value: '9999' } })
  fireEvent.change(within(card).getByLabelText('Toman'), { target: { value: '1' } })
  fireEvent.click(within(card).getByRole('button', { name: 'Add' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Check the numbers')
  expect(within(card).getByLabelText('Days')).toHaveValue('9999')
})
