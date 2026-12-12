import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { accessApi, localName, type Plan, type PlanCatalog, type Price } from '../access/api'
import { formatCount, formatPeriod, formatPrice, formatStorage } from '../access/format'
import { useAccessStore } from '../access/store'
import { useAuthStore } from '../auth/store'
import { Notice } from '../components/AuthForm'
import { paymentsApi } from '../payments/api'
import { paymentErrorKey } from '../payments/errors'
import { SPECTRUM_TABS } from '../spectra/tabs'

// Tools that are planned but not built yet. A plan lists them as coming, so nobody pays
// expecting them now.
const COMING: ReadonlySet<string> = new Set(
  SPECTRUM_TABS.filter((tab) => tab.issue !== null).map((tab) => tab.id),
)

type State = { kind: 'loading' } | { kind: 'ready'; catalog: PlanCatalog } | { kind: 'failed' }

const BUY =
  'rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60'

// Buying one price: sign in first, confirm the email first, then open a card transfer.
function BuyButton({ price, onError }: { price: Price; onError: (key: string) => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const [busy, setBusy] = useState(false)

  if (!user) {
    return (
      <Link to="/signin?next=/pricing" className={BUY}>
        {t('payments.buy.signIn')}
      </Link>
    )
  }

  const buy = async () => {
    if (!user.email_verified) {
      onError('payments.buy.confirmEmail')
      return
    }
    setBusy(true)
    try {
      const payment = await paymentsApi.open(price.id)
      void navigate(`/payments/${payment.id}`)
    } catch (failure) {
      onError(paymentErrorKey(failure, 'open'))
      setBusy(false)
    }
  }

  return (
    <button type="button" disabled={busy} onClick={() => void buy()} className={BUY}>
      {busy ? t('payments.buy.opening') : t('payments.buy.button')}
    </button>
  )
}

function PlanCard({
  plan,
  catalog,
  current,
}: {
  plan: Plan
  catalog: PlanCatalog
  current: boolean
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const names = new Map(catalog.features.map((feature) => [feature.code, localName(feature, language)]))
  const free = plan.code === 'free'
  const [error, setError] = useState<string | null>(null)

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
        <ul className="space-y-2 text-sm">
          {plan.prices.map((price) => (
            <li key={price.id} className="flex flex-wrap items-center justify-between gap-2 font-medium">
              <span>
                {t('access.pricing.perPeriod', {
                  price: formatPrice(price.amount, language, t),
                  period: formatPeriod(price.period_days, language, t),
                })}
              </span>
              {catalog.payments_open ? <BuyButton price={price} onError={setError} /> : null}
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
        ) : catalog.payments_open && plan.prices.length > 0 ? null : (
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            {t('access.pricing.buySoon')}
          </p>
        )}
        {error ? (
          <Notice kind="error">
            {t(error)}{' '}
            {error === 'payments.buy.confirmEmail' ? (
              <Link to="/account" className="underline">
                {t('payments.buy.toAccount')}
              </Link>
            ) : null}
          </Notice>
        ) : null}
      </div>
    </article>
  )
}

export function PricingPage() {
  const { t, i18n } = useTranslation()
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
      {state.kind === 'ready' ? (
        <p className="text-center text-sm text-slate-600 dark:text-slate-400">
          {t('legal.pricingNote', { days: formatCount(state.catalog.refund_days, i18n.language) })}{' '}
          <Link to="/refunds" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
            {t('legal.refundPolicy')}
          </Link>
        </p>
      ) : null}
    </main>
  )
}
