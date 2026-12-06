import { expect, it } from 'vitest'

import { safeNext } from './next'

it('follows a path on this site', () => {
  expect(safeNext('/account')).toBe('/account')
  expect(safeNext('/account?tab=profile')).toBe('/account?tab=profile')
})

it.each([null, '', 'account', 'https://evil.example', '//evil.example', '/\\evil.example'])(
  'goes home instead of to %s',
  (next) => {
    expect(safeNext(next)).toBe('/')
  },
)
