import { expect, it } from 'vitest'

import { ApiError } from '../api'
import { authErrorKey, type AuthAction } from './errors'

it.each<[number, AuthAction, string]>([
  [401, 'signIn', 'credentials'],
  [409, 'signUp', 'emailTaken'],
  [400, 'link', 'invalidLink'],
  [400, 'changePassword', 'wrongPassword'],
  [401, 'other', 'signedOut'],
  [429, 'signIn', 'tooMany'],
  [403, 'signUp', 'otherSite'],
  [422, 'signUp', 'check'],
  [500, 'signIn', 'unknown'],
])('explains status %i on %s', (status, action, key) => {
  expect(authErrorKey(new ApiError('x', status), action)).toBe(`auth.errors.${key}`)
})

it('explains a request that did not reach the server', () => {
  expect(authErrorKey(new TypeError('Failed to fetch'), 'signIn')).toBe('auth.errors.network')
})
