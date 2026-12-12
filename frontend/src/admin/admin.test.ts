import { afterEach, expect, it, vi } from 'vitest'

import { ApiError } from '../api'
import i18n from '../i18n'
import { jsonResponse, stubApi } from '../test-utils'
import { consoleApi, readNumber } from './api'
import { adminErrorKey } from './errors'
import { actionLabel, detailsText } from './format'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('reads numbers typed with Persian digits and separators', () => {
  expect(readNumber('۵۰۰٬۰۰۰')).toBe(500000)
  expect(readNumber('4,500,000')).toBe(4500000)
  expect(readNumber(' ٣٠ ')).toBe(30)
  expect(readNumber('30 days')).toBeNull()
  expect(readNumber('')).toBeNull()
})

it('names known audit actions and keeps unknown ones', () => {
  const t = i18n.getFixedT('en')

  expect(actionLabel('payment.refunded', t)).toBe('Payment refunded')
  expect(actionLabel('something.new', t)).toBe('something.new')
  expect(actionLabel('price.off', i18n.getFixedT('fa'))).toBe('برداشتن قیمت از فروش')
})

it('shows the details of an event without its source', () => {
  expect(detailsText({ source: 'command line', plan: 'pro', days: 30, reason: null })).toBe(
    'plan: pro · days: 30',
  )
  expect(detailsText({ extra: { a: 1 } })).toBe('extra: {"a":1}')
  expect(detailsText(null)).toBe('')
})

it.each([
  ['own_account', 409, 'admin.errors.ownAccount'],
  ['no_such_plan', 404, 'admin.errors.noSuchPlan'],
  ['no_such_price', 404, 'admin.errors.noSuchPrice'],
  ['not_found', 404, 'admin.errors.notFound'],
  [null, 403, 'admin.errors.notAdmin'],
  [null, 409, 'admin.errors.conflict'],
  [null, 422, 'admin.errors.badNumber'],
  [null, 401, 'auth.errors.signedOut'],
  [null, 500, 'auth.errors.unknown'],
])('explains a refusal with code %s and status %s', (code, status, key) => {
  expect(adminErrorKey(new ApiError('x', status, code))).toBe(key)
})

it('blames the network when there was no answer', () => {
  expect(adminErrorKey(new TypeError('Failed to fetch'))).toBe('auth.errors.network')
})

it('asks for accounts, events and payments with only the filters given', async () => {
  const fetchMock = stubApi({
    'GET /api/v1/admin/users?q=sara&offset=25&limit=25': () =>
      jsonResponse({ items: [], total: 0 }),
    'GET /api/v1/admin/users?offset=0&limit=25': () => jsonResponse({ items: [], total: 0 }),
    'GET /api/v1/admin/audit?action=price.&offset=0&limit=50': () =>
      jsonResponse({ items: [], total: 0 }),
    'GET /api/v1/admin/payments?status=paid': () => jsonResponse([]),
  })

  await consoleApi.users(' sara ', 25)
  await consoleApi.users('   ')
  await consoleApi.audit('price.', '  ')
  await consoleApi.paymentsWith('paid')

  expect(fetchMock).toHaveBeenCalledTimes(4)
})
