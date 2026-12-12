import { useTranslation } from 'react-i18next'

import { formatCount } from '../access/format'

interface PagerProps {
  offset: number
  pageSize: number
  total: number
  onChange: (offset: number) => void
}

const BUTTON =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition hover:border-indigo-400 disabled:opacity-50 dark:border-slate-700'

// Previous and next buttons for a long list, with the page number; nothing for a single page.
export function Pager({ offset, pageSize, total, onChange }: PagerProps) {
  const { t, i18n } = useTranslation()
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  const page = Math.floor(offset / pageSize) + 1
  return (
    <nav aria-label={t('admin.pager.page', { page, pages })} className="flex items-center gap-3">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(0, offset - pageSize))}
        className={BUTTON}
      >
        {t('admin.pager.previous')}
      </button>
      <span className="text-sm">
        {t('admin.pager.page', {
          page: formatCount(page, i18n.language),
          pages: formatCount(pages, i18n.language),
        })}
      </span>
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(offset + pageSize)}
        className={BUTTON}
      >
        {t('admin.pager.next')}
      </button>
    </nav>
  )
}
