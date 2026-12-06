import { expect, it } from 'vitest'

import { authEn, authFa } from './auth'

function entries(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, inner]) =>
    entries(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts in English and Persian', () => {
  const keys = (table: unknown) => entries(table).map(([key]) => key).sort()

  expect(keys(authFa)).toEqual(keys(authEn))
})

it('has no empty text', () => {
  const texts = [...entries(authEn), ...entries(authFa)].map(([, text]) => text)

  expect(texts.every((text) => typeof text === 'string' && text.trim() !== '')).toBe(true)
})

it('has a Persian text for every error the page can show', () => {
  expect(Object.keys(authFa.errors).sort()).toEqual(
    ['check', 'credentials', 'emailTaken', 'invalidLink', 'network', 'otherSite', 'signedOut', 'tooMany', 'unknown', 'wrongPassword'],
  )
})
