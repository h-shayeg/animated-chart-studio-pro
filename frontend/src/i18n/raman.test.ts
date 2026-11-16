import { expect, it } from 'vitest'

import { ramanEn, ramanFa } from './raman'

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, inner]) =>
    keys(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts in English and Persian', () => {
  expect(keys(ramanFa).sort()).toEqual(keys(ramanEn).sort())
})

it('has no empty text', () => {
  const texts = [ramanEn, ramanFa].flatMap((table) =>
    keys(table).map((key) =>
      key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], table),
    ),
  )

  expect(texts.every((text) => typeof text === 'string' && text.trim() !== '')).toBe(true)
})
