import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { formatCount, formatDateTime } from '../access/format'
import { AUDIT_PAGE_SIZE, consoleApi, type AuditEvent, type Paged } from '../admin/api'
import { adminErrorKey } from '../admin/errors'
import { actionLabel, detailsText } from '../admin/format'
import { Notice } from '../components/AuthForm'
import { Pager } from '../components/Pager'
import { CARD, Facts, INPUT, PRIMARY } from '../components/ProjectParts'

const GROUPS = ['payment', 'subscription', 'user', 'price'] as const

interface Filter {
  action: string
  target: string
}

// What admins and the command line changed, newest first, with a filter by kind and target.
export function AdminAuditPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [draft, setDraft] = useState<Filter>({ action: '', target: '' })
  const [filter, setFilter] = useState<Filter>({ action: '', target: '' })
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<Paged<AuditEvent> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    consoleApi
      .audit(filter.action, filter.target, offset)
      .then((found) => {
        if (current) setPage(found)
      })
      .catch((failure: unknown) => {
        if (current) setError(adminErrorKey(failure))
      })
    return () => {
      current = false
    }
  }, [filter, offset])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setOffset(0)
    setFilter(draft)
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-16">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{t('admin.audit.title')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('admin.audit.intro')}</p>
      </header>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t('admin.audit.kind')}
          <select
            value={draft.action}
            onChange={(event) => setDraft({ ...draft, action: event.target.value })}
            className={INPUT}
          >
            <option value="">{t('admin.audit.all')}</option>
            {GROUPS.map((group) => (
              <option key={group} value={`${group}.`}>
                {t(`admin.audit.groups.${group}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          {t('admin.audit.target')}
          <input
            dir="ltr"
            value={draft.target}
            maxLength={64}
            onChange={(event) => setDraft({ ...draft, target: event.target.value })}
            className={INPUT}
          />
        </label>
        <button type="submit" className={PRIMARY}>
          {t('admin.audit.find')}
        </button>
      </form>
      {error ? <Notice kind="error">{t(error)}</Notice> : null}
      {page === null ? null : (
        <section className={`${CARD} space-y-4`}>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('admin.audit.found', { n: formatCount(page.total, language) })}
          </p>
          {page.items.length === 0 ? (
            <p className="text-sm">{t('admin.audit.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
              {page.items.map((event) => (
                <li key={event.id} className="space-y-1 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{actionLabel(event.action, t)}</span>
                    <Facts
                      items={[
                        formatDateTime(event.created_at, language),
                        event.actor_email ?? t('admin.audit.commandLine'),
                        event.ip_address ? t('admin.audit.from', { ip: event.ip_address }) : null,
                      ].filter(Boolean)}
                    />
                  </div>
                  <p
                    dir="ltr"
                    className="text-start font-mono text-xs break-all text-slate-600 dark:text-slate-400"
                  >
                    {[
                      event.target_type && `${event.target_type} ${event.target_id ?? ''}`,
                      detailsText(event.details),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <Pager
            offset={offset}
            pageSize={AUDIT_PAGE_SIZE}
            total={page.total}
            onChange={setOffset}
          />
        </section>
      )}
    </main>
  )
}
