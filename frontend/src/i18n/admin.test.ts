import { expect, it } from 'vitest'

import { adminEn, adminFa } from './admin'

function entries(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, inner]) =>
    entries(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts and placeholders in English and Persian, none of them empty', () => {
  const placeholders = (text: unknown) =>
    String(text)
      .match(/{{\w+}}/g)
      ?.sort() ?? []
  const persian = new Map(entries(adminFa))

  for (const [key, text] of entries(adminEn)) {
    expect(persian.has(key), key).toBe(true)
    expect(placeholders(persian.get(key)), key).toEqual(placeholders(text))
    expect(String(persian.get(key)).trim(), key).not.toBe('')
    expect(String(text).trim(), key).not.toBe('')
  }
  expect(persian.size).toBe(entries(adminEn).length)
})
