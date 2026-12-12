import { expect, it } from 'vitest'

import { ftirEn, ftirFa } from './ftir'

function keys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, inner]) =>
    keys(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

it('has the same texts in English and Persian', () => {
  expect(keys(ftirFa).sort()).toEqual(keys(ftirEn).sort())
})

it('has no empty text', () => {
  const texts = [ftirEn, ftirFa].flatMap((table) =>
    keys(table).map((key) =>
      key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], table),
    ),
  )

  expect(texts.every((text) => typeof text === 'string' && text.trim() !== '')).toBe(true)
})
