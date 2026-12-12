import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { localName } from '../access/api'
import { formatCount, formatPeriod, formatPrice } from '../access/format'
import { consoleApi, readNumber, type AdminPlan, type AdminPrice } from '../admin/api'
import { adminErrorKey } from '../admin/errors'
import { Notice } from '../components/AuthForm'
import { ConfirmButton } from '../components/ConfirmButton'
import { BUTTON, CARD, INPUT, PRIMARY } from '../components/ProjectParts'
import { formatBytes } from '../projects/format'

type Message = { kind: 'error' | 'success'; key: string } | null

interface PriceRowProps {
  plan: AdminPlan
  price: AdminPrice
  // Makes the change and says whether it worked.
  onChange: (change: () => Promise<AdminPlan>, done: string) => Promise<boolean>
}

function PriceRow({ plan, price, onChange }: PriceRowProps) {
  const { t, i18n } = useTranslation()
  const [toman, setToman] = useState(String(price.toman))
  const value = readNumber(toman)
  const changed = value !== null && (value !== price.toman || !price.is_active)

  return (
    <li className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="w-28 font-medium">{formatPeriod(price.period_days, i18n.language, t)}</span>
      <input
        aria-label={`${t('admin.plans.price')}: ${formatPeriod(price.period_days, i18n.language, t)}`}
        inputMode="numeric"
        dir="ltr"
        value={toman}
        onChange={(event) => setToman(event.target.value)}
        className={`${INPUT} w-36`}
      />
      <span className="text-xs text-slate-500 dark:text-slate-400">
        {formatPrice(price.amount, i18n.language, t)} ·{' '}
        {price.is_active ? t('admin.plans.onSale') : t('admin.plans.offSale')}
      </span>
      <button
        type="button"
        disabled={!changed}
        onClick={() =>
          value !== null &&
          void onChange(
            () => consoleApi.setPrice(plan.code, price.period_days, value),
            'admin.plans.saved',
          )
        }
        className={BUTTON}
      >
        {t('admin.plans.save')}
      </button>
      {price.is_active ? (
        <ConfirmButton
          label={t('admin.plans.takeOff')}
          question={t('admin.plans.intro')}
          confirmLabel={t('admin.plans.takeOff')}
          onConfirm={() =>
            onChange(
              () => consoleApi.priceOff(plan.code, price.period_days),
              'admin.plans.takenOff',
            )
          }
        />
      ) : null}
    </li>
  )
}

function AddPrice({ plan, onChange }: Omit<PriceRowProps, 'price'>) {
  const { t } = useTranslation()
  const [days, setDays] = useState('')
  const [toman, setToman] = useState('')
  const dayCount = readNumber(days)
  const amount = readNumber(toman)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (dayCount === null || amount === null) return
    void onChange(() => consoleApi.setPrice(plan.code, dayCount, amount), 'admin.plans.saved').then(
      (worked) => {
        if (!worked) return
        setDays('')
        setToman('')
      },
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <span className="w-full text-sm font-medium">{t('admin.plans.addTitle')}</span>
      <label className="flex flex-col gap-1 text-xs">
        {t('admin.plans.days')}
        <input
          inputMode="numeric"
          dir="ltr"
          value={days}
          onChange={(event) => setDays(event.target.value)}
          className={`${INPUT} w-24`}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        {t('admin.plans.toman')}
        <input
          inputMode="numeric"
          dir="ltr"
          value={toman}
          onChange={(event) => setToman(event.target.value)}
          className={`${INPUT} w-36`}
        />
      </label>
      <button type="submit" disabled={!dayCount || !amount} className={PRIMARY}>
        {t('admin.plans.add')}
      </button>
    </form>
  )
}

function PlanCard({ plan, onChange }: Omit<PriceRowProps, 'price'>) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const projects =
    plan.max_projects === null
      ? t('admin.plans.anyProjects')
      : t('admin.plans.projects', { n: formatCount(plan.max_projects, language) })
  const storage =
    plan.max_storage_mb === null
      ? t('admin.plans.anyStorage')
      : t('admin.plans.storage', {
          size: formatBytes(plan.max_storage_mb * 1024 * 1024, language, t),
        })

  return (
    <section className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-lg font-semibold">{localName(plan, language)}</h2>
        <code className="text-xs text-slate-500">{plan.code}</code>
        {plan.is_public ? null : (
          <span className="text-xs text-amber-700 dark:text-amber-300">
            {t('admin.plans.hidden')}
          </span>
        )}
      </div>
      <p className="text-sm">{t('admin.plans.limits', { projects, storage })}</p>
      <p className="text-sm">
        <span className="text-slate-500 dark:text-slate-400">{t('admin.plans.includes')}: </span>
        {plan.features.join(', ')}
      </p>
      {plan.code === 'free' ? null : (
        <>
          {plan.prices.length === 0 ? (
            <p className="text-sm">{t('admin.plans.noPrices')}</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {plan.prices.map((price) => (
                <PriceRow
                  key={`${price.period_days}:${price.toman}:${price.is_active}`}
                  plan={plan}
                  price={price}
                  onChange={onChange}
                />
              ))}
            </ul>
          )}
          <AddPrice plan={plan} onChange={onChange} />
        </>
      )}
    </section>
  )
}

// Every plan with its limits and features, and the prices of the paid ones to change.
export function AdminPlansPage() {
  const { t } = useTranslation()
  const [plans, setPlans] = useState<AdminPlan[] | null>(null)
  const [message, setMessage] = useState<Message>(null)

  useEffect(() => {
    consoleApi
      .plans()
      .then(setPlans)
      .catch((failure: unknown) => setMessage({ kind: 'error', key: adminErrorKey(failure) }))
  }, [])

  const change = async (request: () => Promise<AdminPlan>, done: string) => {
    setMessage(null)
    try {
      const updated = await request()
      setPlans(
        (current) => current?.map((plan) => (plan.code === updated.code ? updated : plan)) ?? null,
      )
      setMessage({ kind: 'success', key: done })
      return true
    } catch (failure) {
      setMessage({ kind: 'error', key: adminErrorKey(failure) })
      return false
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 pt-6 pb-16">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{t('admin.plans.title')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('admin.plans.intro')}</p>
      </header>
      {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
      {plans?.map((plan) => (
        <PlanCard key={plan.code} plan={plan} onChange={change} />
      ))}
    </main>
  )
}
