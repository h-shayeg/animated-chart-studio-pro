import { expect, it } from 'vitest'

import { xpsEn, xpsFa } from './xps'

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, inner]) =>
    keys(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts in English and Persian', () => {
  expect(keys(xpsFa).sort()).toEqual(keys(xpsEn).sort())
})

it('has no empty text', () => {
  const texts = [xpsEn, xpsFa].flatMap((table) =>
    keys(table).map((key) =>
      key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], table),
    ),
  )

  expect(texts.every((text) => typeof text === 'string' && text.trim() !== '')).toBe(true)
})
