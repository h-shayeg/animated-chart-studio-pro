import { expect, it } from 'vitest'

import { ApiError } from '../api'
import { groupCardNumber } from './api'
import { paymentErrorKey, type PaymentAction } from './errors'

it('writes a card number in groups of four', () => {
  expect(groupCardNumber('6037991234567890')).toBe('6037 9912 3456 7890')
})

it.each<[number, string, PaymentAction, string]>([
  [503, 'Payment is not open yet.', 'open', 'payments.errors.closed'],
  [503, 'Too many payments are waiting right now.', 'open', 'payments.errors.busy'],
  [403, 'Confirm your email address before paying.', 'open', 'payments.errors.emailNotVerified'],
  [403, 'This page is for admins.', 'admin', 'payments.errors.notAdmin'],
  [409, 'You already have 3 payments waiting.', 'open', 'payments.errors.tooMany'],
  [409, 'This payment is no longer waiting.', 'act', 'payments.errors.notWaiting'],
  [401, 'Sign in to continue.', 'act', 'auth.errors.signedOut'],
  [500, 'boom', 'admin', 'auth.errors.unknown'],
])('explains status %i (%s)', (status, message, action, key) => {
  expect(paymentErrorKey(new ApiError(message, status), action)).toBe(key)
})

it('explains a request that did not reach the server', () => {
  expect(paymentErrorKey(new TypeError('Failed to fetch'), 'open')).toBe('auth.errors.network')
})
