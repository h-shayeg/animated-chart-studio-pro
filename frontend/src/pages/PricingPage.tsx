import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { accessApi, localName, type Plan, type PlanCatalog } from '../access/api'
import { formatCount, formatPeriod, formatPrice, formatStorage } from '../access/format'
import { useAccessStore } from '../access/store'
import { Notice } from '../components/AuthForm'
import { SPECTRUM_TABS } from '../spectra/tabs'

// Tools that are planned but not built yet. A plan lists them as coming, so nobody pays
// expecting them now.
const COMING: ReadonlySet<string> = new Set(
  SPECTRUM_TABS.filter((tab) => tab.issue !== null).map((tab) => tab.id),
)

type State = { kind: 'loading' } | { kind: 'ready'; catalog: PlanCatalog } | { kind: 'failed' }

function PlanCard({ plan, catalog, current }: { plan: Plan; catalog: PlanCatalog; current: boolean }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const names = new Map(catalog.features.map((feature) => [feature.code, localName(feature, language)]))
  const free = plan.code === 'free'

  return (
    <article
      aria-label={localName(plan, language)}
      className={`flex flex-col gap-4 rounded-2xl border bg-white/80 p-6 shadow-sm dark:bg-slate-900/70 ${
        current
          ? 'border-indigo-500 ring-2 ring-indigo-500/30'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{localName(plan, language)}</h2>
        {current ? (
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200">
            {t('access.pricing.yourPlan')}
          </span>
        ) : null}
      </header>

      {free ? null : plan.prices.length > 0 ? (
        <ul className="space-y-1 text-sm">
          {plan.prices.map((price) => (
            <li key={price.id} className="font-medium">
              {t('access.pricing.perPeriod', {
                price: formatPrice(price.amount, language, t),
                period: formatPeriod(price.period_days, language, t),
              })}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('access.pricing.pricesSoon')}</p>
      )}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">{t('access.pricing.includes')}</h3>
        <ul className="space-y-1 text-sm">
          {plan.features.map((code) => (
            <li key={code} className="flex gap-2">
              <span aria-hidden="true" className="text-emerald-600 dark:text-emerald-400">
                ✓
              </span>
              <span>
                {names.get(code) ?? code}
                {COMING.has(code) ? (
                  <span className="ms-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {t('access.pricing.soon')}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <ul className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
        <li>
          {plan.max_projects === null
            ? t('access.pricing.projectsUnlimited')
            : t('access.pricing.projectsLimited', { n: formatCount(plan.max_projects, language) })}
        </li>
        {plan.max_storage_mb !== null ? (
          <li>{t('access.pricing.storage', { size: formatStorage(plan.max_storage_mb, language, t) })}</li>
        ) : null}
      </ul>

      <div className="mt-auto space-y-2">
        {free ? (
          <Link
            to="/"
            className="block rounded-lg border border-slate-300 px-4 py-2 text-center text-sm font-medium dark:border-slate-700"
          >
            {t('access.pricing.startFree')}
          </Link>
        ) : (
          <>
            {/* Payment arrives in the next step of the roadmap. */}
            <button
              type="button"
              disabled
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-60"
            >
              {t('access.pricing.buy')}
            </button>
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              {t('access.pricing.buySoon')}
            </p>
          </>
        )}
      </div>
    </article>
  )
}

export function PricingPage() {
  const { t } = useTranslation()
  const currentPlan = useAccessStore((state) => state.access?.plan?.code)
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    let active = true
    accessApi
      .plans()
      .then((catalog) => active && setState({ kind: 'ready', catalog }))
      .catch(() => active && setState({ kind: 'failed' }))
    return () => {
      active = false
    }
  }, [])

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pt-8 pb-16">
      <section className="space-y-2 text-center">
        <h1 className="text-3xl font-extrabold">{t('access.pricing.title')}</h1>
        <p className="mx-auto max-w-2xl text-slate-600 dark:text-slate-400">{t('access.pricing.intro')}</p>
      </section>
      {state.kind === 'loading' ? <p className="text-center text-sm">{t('access.pricing.loading')}</p> : null}
      {state.kind === 'failed' ? <Notice kind="error">{t('access.pricing.failed')}</Notice> : null}
      {state.kind === 'ready' ? (
        <div className="grid gap-6 md:grid-cols-2">
          {state.catalog.plans.map((plan) => (
            <PlanCard
              key={plan.code}
              plan={plan}
              catalog={state.catalog}
              current={plan.code === currentPlan}
            />
          ))}
        </div>
      ) : null}
    </main>
  )
}
