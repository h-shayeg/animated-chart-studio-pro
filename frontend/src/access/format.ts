import type { TFunction } from 'i18next'

function numberFormat(language: string): Intl.NumberFormat {
  return new Intl.NumberFormat(language === 'fa' ? 'fa-IR' : 'en-US')
}

// Prices are kept in rials and shown in tomans, as people in Iran count: 10 rials = 1 toman.
export function formatPrice(rials: number, language: string, t: TFunction): string {
  return `${numberFormat(language).format(rials / 10)} ${t('access.currency.toman')}`
}

// A whole number in the digits of the language: ۳ in Persian, 3 in English.
export function formatCount(value: number, language: string): string {
  return numberFormat(language).format(value)
}

export function formatRials(rials: number, language: string, t: TFunction): string {
  return `${numberFormat(language).format(rials)} ${t('access.currency.rial')}`
}

export function formatPeriod(days: number, language: string, t: TFunction): string {
  if (days === 365) return t('access.period.year')
  if (days % 30 === 0) {
    const months = days / 30
    if (months === 1) return t('access.period.month')
    return t('access.period.months', { n: formatCount(months, language) })
  }
  return t('access.period.days', { n: formatCount(days, language) })
}

export function formatStorage(megabytes: number, language: string, t: TFunction): string {
  const format = numberFormat(language)
  if (megabytes >= 1024 && megabytes % 1024 === 0) {
    return t('access.size.gb', { size: format.format(megabytes / 1024) })
  }
  return t('access.size.mb', { size: format.format(megabytes) })
}

export function formatDate(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(language === 'fa' ? 'fa-IR' : 'en-GB')
}

export function formatDateTime(iso: string, language: string): string {
  return new Date(iso).toLocaleString(language === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}
