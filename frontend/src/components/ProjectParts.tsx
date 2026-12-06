import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate } from 'react-router'

import { useAuthStore } from '../auth/store'
import { needsBiggerPlan, projectErrorKey } from '../projects/errors'

// The pieces the pages about saved work are built from.

export const CARD =
  'rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70'
export const BUTTON =
  'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition hover:border-indigo-400 disabled:opacity-60 dark:border-slate-700'
export const PRIMARY =
  'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60'
export const INPUT =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900'

// The error of a request about saved work, with a link to the plans when a bigger one would help.
export function ProblemNote({ error }: { error: unknown }) {
  const { t } = useTranslation()
  return (
    <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
      {t(projectErrorKey(error))}{' '}
      {needsBiggerPlan(error) ? (
        <Link to="/pricing" className="font-medium underline">
          {t('projects.usage.seePlans')}
        </Link>
      ) : null}
    </p>
  )
}

// Pages about saved work need an account; a visitor is sent to sign in and brought back.
export function SignedIn({ next, children }: { next: string; children: ReactNode }) {
  const { t } = useTranslation()
  const status = useAuthStore((state) => state.status)
  if (status === 'unknown') return <p className="mt-10 text-center text-sm">{t('auth.working')}</p>
  if (status === 'anonymous') {
    return <Navigate to={`/signin?next=${encodeURIComponent(next)}`} replace />
  }
  return children
}

// A line of small facts, such as tool · file · date. Each fact is isolated, so a file name in
// Latin letters does not pull the Persian date next to it out of order.
export function Facts({ items, className = '' }: { items: ReactNode[]; className?: string }) {
  return (
    <span className={`text-xs text-slate-500 dark:text-slate-400 ${className}`}>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? ' · ' : null}
          <bdi>{item}</bdi>
        </Fragment>
      ))}
    </span>
  )
}
