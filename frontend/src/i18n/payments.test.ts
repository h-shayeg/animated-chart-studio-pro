import { expect, it } from 'vitest'

import { paymentsEn, paymentsFa } from './payments'

function entries(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, inner]) =>
    entries(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts and placeholders in English and Persian, none of them empty', () => {
  const placeholders = (text: unknown) => String(text).match(/{{\w+}}/g)?.sort() ?? []
  const persian = new Map(entries(paymentsFa))

  for (const [key, text] of entries(paymentsEn)) {
    expect(persian.has(key), key).toBe(true)
    expect(placeholders(persian.get(key)), key).toEqual(placeholders(text))
    expect(String(persian.get(key)).trim(), key).not.toBe('')
    expect(String(text).trim(), key).not.toBe('')
  }
  expect(persian.size).toBe(entries(paymentsEn).length)
})
