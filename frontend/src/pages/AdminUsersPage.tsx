import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { formatCount, formatDate } from '../access/format'
import { consoleApi, PAGE_SIZE, type AdminUserRow, type Paged } from '../admin/api'
import { adminErrorKey } from '../admin/errors'
import { Notice } from '../components/AuthForm'
import { Pager } from '../components/Pager'
import { CARD, INPUT, PRIMARY } from '../components/ProjectParts'

function Badges({ user }: { user: AdminUserRow }) {
  const { t } = useTranslation()
  const badges = [
    user.role === 'admin'
      ? ['admin', 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200']
      : null,
    user.is_active
      ? null
      : ['off', 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'],
    user.email_verified
      ? null
      : ['unverified', 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'],
  ].filter((item): item is string[] => item !== null)
  return (
    <>
      {badges.map(([key, colour]) => (
        <span key={key} className={`rounded-full px-2 py-0.5 text-xs font-medium ${colour}`}>
          {t(`admin.users.${key}`)}
        </span>
      ))}
    </>
  )
}

// The accounts, newest first, with a search by address or name.
export function AdminUsersPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [page, setPage] = useState<Paged<AdminUserRow> | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    consoleApi
      .users(query, offset)
      .then((found) => {
        if (current) setPage(found)
      })
      .catch((failure: unknown) => {
        if (current) setError(adminErrorKey(failure))
      })
    return () => {
      current = false
    }
  }, [query, offset])

  const find = (event: FormEvent) => {
    event.preventDefault()
    setOffset(0)
    setQuery(search)
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-16">
      <h1 className="text-2xl font-bold">{t('admin.users.title')}</h1>
      <form onSubmit={find} className="flex flex-wrap gap-2">
        <input
          aria-label={t('admin.users.search')}
          placeholder={t('admin.users.search')}
          value={search}
          maxLength={200}
          onChange={(event) => setSearch(event.target.value)}
          className={`${INPUT} min-w-0 flex-1`}
        />
        <button type="submit" className={PRIMARY}>
          {t('admin.users.find')}
        </button>
      </form>
      {error ? <Notice kind="error">{t(error)}</Notice> : null}
      {page === null ? null : (
        <section className={`${CARD} space-y-4`}>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('admin.users.found', { n: formatCount(page.total, language) })}
          </p>
          {page.items.length === 0 ? (
            <p className="text-sm">{t('admin.users.none')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2 text-start font-medium">{t('admin.users.email')}</th>
                    <th className="py-2 text-start font-medium">{t('admin.users.plan')}</th>
                    <th className="py-2 text-start font-medium">{t('admin.users.until')}</th>
                    <th className="py-2 text-start font-medium">{t('admin.users.joined')}</th>
                    <th className="py-2 text-start font-medium">{t('admin.users.lastSignIn')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {page.items.map((user) => (
                    <tr key={user.id}>
                      <td className="space-x-2 py-2 rtl:space-x-reverse">
                        <Link
                          to={`/admin/users/${user.id}`}
                          dir="ltr"
                          className="font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                        >
                          {user.email}
                        </Link>
                        {user.display_name ? (
                          <span className="text-slate-500 dark:text-slate-400">
                            {user.display_name}
                          </span>
                        ) : null}
                        <Badges user={user} />
                      </td>
                      <td className="py-2">{user.plan ?? '—'}</td>
                      <td className="py-2">
                        {user.ends_at ? formatDate(user.ends_at, language) : '—'}
                      </td>
                      <td className="py-2">{formatDate(user.created_at, language)}</td>
                      <td className="py-2">
                        {user.last_login_at
                          ? formatDate(user.last_login_at, language)
                          : t('admin.users.never')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager offset={offset} pageSize={PAGE_SIZE} total={page.total} onChange={setOffset} />
        </section>
      )}
    </main>
  )
}
