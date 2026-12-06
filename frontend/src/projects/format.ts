import type { TFunction } from 'i18next'

// A size in bytes as people read it: 820 bytes, 4.2 KB, 1.5 MB, 2 GB, in the language's digits.
export function formatBytes(bytes: number, language: string, t: TFunction): string {
  const format = new Intl.NumberFormat(language === 'fa' ? 'fa-IR' : 'en-US', {
    maximumFractionDigits: 1,
  })
  const units: [string, number][] = [
    ['projects.size.gb', 1024 ** 3],
    ['projects.size.mb', 1024 ** 2],
    ['projects.size.kb', 1024],
  ]
  for (const [key, size] of units) {
    if (bytes >= size) return t(key, { size: format.format(bytes / size) })
  }
  return t('projects.size.bytes', { size: format.format(bytes) })
}

// How full a limit is, from 0 to 1; 0 when there is no limit.
export function fullness(used: number, max: number | null): number {
  if (max === null) return 0
  if (max <= 0) return 1
  return Math.min(1, used / max)
}
