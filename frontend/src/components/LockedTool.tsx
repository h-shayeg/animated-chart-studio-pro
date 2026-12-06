import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { useAuthStore } from '../auth/store'
import type { SpectrumTabId } from '../spectra/tabs'

const BUTTON =
  'rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium transition hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800'
const PRIMARY =
  'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500'

// Shown in the tab of a paid tool for someone whose plan does not include it.
export function LockedTool({ tab }: { tab: SpectrumTabId }) {
  const { t } = useTranslation()
  const signedIn = useAuthStore((state) => state.status === 'signed-in')

  return (
    <section
      role="tabpanel"
      aria-labelledby={`tab-${tab}`}
      className="space-y-4 rounded-b-xl border border-t-0 border-slate-200 bg-slate-50/80 p-8 text-center dark:border-slate-800 dark:bg-slate-900/60"
    >
      <LockIcon className="mx-auto size-10 text-indigo-500" />
      <h2 className="text-xl font-bold">
        {t('access.locked.title', { name: t(`spectra.tabTitles.${tab}`) })}
      </h2>
      <p className="mx-auto max-w-xl text-sm text-slate-600 dark:text-slate-400">
        {signedIn ? t('access.locked.signedIn') : t('access.locked.signedOut')}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {signedIn ? (
          <Link to="/pricing" className={PRIMARY}>
            {t('access.locked.seePlans')}
          </Link>
        ) : (
          <>
            <Link to="/signup" className={PRIMARY}>
              {t('access.locked.signUp')}
            </Link>
            <Link to="/signin" className={BUTTON}>
              {t('access.locked.signIn')}
            </Link>
            <Link to="/pricing" className={BUTTON}>
              {t('access.locked.seePlans')}
            </Link>
          </>
        )}
      </div>
    </section>
  )
}

export function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
