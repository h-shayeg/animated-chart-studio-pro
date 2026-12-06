import { expect, it } from 'vitest'

import i18n from '../i18n'
import { formatCount, formatPeriod, formatPrice, formatStorage } from './format'

const en = i18n.getFixedT('en')
const fa = i18n.getFixedT('fa')

it('shows prices in tomans, with the digits of the language', () => {
  expect(formatPrice(5_000_000, 'en', en)).toBe('500,000 toman')
  expect(formatPrice(5_000_000, 'fa', fa)).toBe('۵۰۰٬۰۰۰ تومان')
})

it.each([
  [30, '1 month', '۱ ماه'],
  [90, '3 months', '۳ ماه'],
  [365, '1 year', '۱ سال'],
  [7, '7 days', '۷ روز'],
])('names a period of %i days', (days, english, persian) => {
  expect(formatPeriod(days, 'en', en)).toBe(english)
  expect(formatPeriod(days, 'fa', fa)).toBe(persian)
})

it('shows storage in megabytes or gigabytes', () => {
  expect(formatStorage(50, 'en', en)).toBe('50 MB')
  expect(formatStorage(2048, 'en', en)).toBe('2 GB')
  expect(formatStorage(2048, 'fa', fa)).toBe('۲ گیگابایت')
  expect(formatStorage(1500, 'en', en)).toBe('1,500 MB')
})

it('writes whole numbers in the digits of the language', () => {
  expect(formatCount(3, 'fa')).toBe('۳')
  expect(formatCount(3, 'en')).toBe('3')
})
