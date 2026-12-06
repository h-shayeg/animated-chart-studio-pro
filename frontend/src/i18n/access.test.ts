import { expect, it } from 'vitest'

import { accessEn, accessFa } from './access'

function entries(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, inner]) =>
    entries(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts in English and Persian, none of them empty', () => {
  const keys = (table: unknown) => entries(table).map(([key]) => key).sort()
  const texts = [...entries(accessEn), ...entries(accessFa)].map(([, text]) => text)

  expect(keys(accessFa)).toEqual(keys(accessEn))
  expect(texts.every((text) => typeof text === 'string' && text.trim() !== '')).toBe(true)
})

it('uses the same placeholders in both languages', () => {
  const placeholders = (text: unknown) => String(text).match(/{{\w+}}/g)?.sort() ?? []
  const persian = new Map(entries(accessFa))

  for (const [key, text] of entries(accessEn)) {
    expect(placeholders(persian.get(key)), key).toEqual(placeholders(text))
  }
})
