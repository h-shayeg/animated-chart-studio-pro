import { expect, it } from 'vitest'

import { LEGAL, LEGAL_PAGES } from '../legal/content'
import { legalEn, legalFa } from './legal'

function entries(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]]
  return Object.entries(value).flatMap(([key, inner]) =>
    entries(inner, prefix === '' ? key : `${prefix}.${key}`),
  )
}

const placeholders = (text: unknown) =>
  String(text)
    .match(/{{\w+}}/g)
    ?.sort() ?? []

it('has the same words around the pages in English and Persian, none of them empty', () => {
  const persian = new Map(entries(legalFa))

  for (const [key, text] of entries(legalEn)) {
    expect(persian.has(key), key).toBe(true)
    expect(placeholders(persian.get(key)), key).toEqual(placeholders(text))
    expect(String(persian.get(key)).trim(), key).not.toBe('')
  }
  expect(persian.size).toBe(entries(legalEn).length)
})

it.each(LEGAL_PAGES)('has the %s page with the same sections in both languages', (page) => {
  const { en, fa } = LEGAL[page]

  expect(placeholders(fa.intro)).toEqual(placeholders(en.intro))
  expect(fa.sections).toHaveLength(en.sections.length)
  en.sections.forEach((section, i) => {
    const other = fa.sections[i]
    expect(placeholders(other.heading), section.heading).toEqual(placeholders(section.heading))
    expect(other.paragraphs, section.heading).toHaveLength(section.paragraphs.length)
    section.paragraphs.forEach((paragraph, j) => {
      expect(placeholders(other.paragraphs[j]), paragraph).toEqual(placeholders(paragraph))
      expect(other.paragraphs[j].trim()).not.toBe('')
    })
  })
})

it('names the seller on every page, and the refund period where it matters', () => {
  for (const page of LEGAL_PAGES) {
    expect(LEGAL[page].en.intro).toContain('{{seller}}')
  }
  expect(JSON.stringify(LEGAL.refunds.en)).toContain('{{days}}')
  expect(JSON.stringify(LEGAL.terms.en)).toContain('{{days}}')
})
