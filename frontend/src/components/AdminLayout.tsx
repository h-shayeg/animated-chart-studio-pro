import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet } from 'react-router'

import { useAuthStore } from '../auth/store'

const TABS = ['payments', 'users', 'plans', 'audit'] as const

// The frame of every admin page: only admins get in, and a tab for each part.
export function AdminLayout() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const status = useAuthStore((state) => state.status)

  if (status === 'unknown') return <p className="mt-10 text-center text-sm">{t('auth.working')}</p>
  if (user?.role !== 'admin') return <Navigate to="/" replace />

  return (
    <>
      <nav aria-label={t('admin.title')} className="mx-auto max-w-5xl px-4 pt-6">
        <ul className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-slate-800">
          {TABS.map((tab) => (
            <li key={tab}>
              <NavLink
                to={`/admin/${tab}`}
                className={({ isActive }) =>
                  `-mb-px inline-block border-b-2 px-3 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'border-indigo-600 text-indigo-700 dark:text-indigo-300'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`
                }
              >
                {t(`admin.nav.${tab}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </>
  )
}
