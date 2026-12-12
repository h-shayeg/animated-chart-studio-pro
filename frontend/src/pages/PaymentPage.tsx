import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'

import { localName } from '../access/api'
import { formatDateTime, formatPeriod, formatPrice, formatRials } from '../access/format'
import { useAccessStore } from '../access/store'
import { useAuthStore } from '../auth/store'
import { AuthCard, Notice, SubmitButton } from '../components/AuthForm'
import { CopyButton } from '../components/CopyButton'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { groupCardNumber, paymentsApi, type Payment } from '../payments/api'
import { paymentErrorKey } from '../payments/errors'

// How often a waiting payment is looked at again, so the page shows the confirmation by itself.
export const POLL_MS = 20_000

const LINK = 'text-sm font-medium text-indigo-600 underline dark:text-indigo-300'

function Instructions({ payment, onChange }: { payment: Payment; onChange: (next: Payment) => void }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [last4, setLast4] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const card = payment.card

  const claim = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onChange(await paymentsApi.claim(payment.id, last4 || null))
    } catch (failure) {
      setError(paymentErrorKey(failure, 'act'))
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    try {
      onChange(await paymentsApi.cancel(payment.id))
    } catch (failure) {
      setError(paymentErrorKey(failure, 'act'))
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-center dark:border-indigo-800 dark:bg-indigo-950/40">
        <p className="text-sm">{t('payments.page.amount')}</p>
        <p className="text-3xl font-extrabold" data-testid="amount-toman">
          {formatPrice(payment.amount, language, t)}
        </p>
        <p className="flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <span>{formatRials(payment.amount, language, t)}</span>
          <CopyButton text={String(payment.amount)} label={t('payments.page.amount')} />
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('payments.page.amountHelp')}</p>
      </div>

      {card ? (
        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('payments.page.card')}</dt>
            <dd className="flex items-center gap-2">
              <span dir="ltr" className="font-mono text-base font-semibold tracking-wider">
                {groupCardNumber(card.number)}
              </span>
              <CopyButton text={card.number} label={t('payments.page.card')} />
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">{t('payments.page.holder')}</dt>
            <dd className="font-medium">{card.holder}</dd>
          </div>
          {card.bank ? (
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">{t('payments.page.bank')}</dt>
              <dd className="font-medium">{card.bank}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {payment.expires_at ? (
        <p className="text-sm">{t('payments.page.held', { time: formatDateTime(payment.expires_at, language) })}</p>
      ) : null}

      <ol className="list-decimal space-y-1 ps-5 text-sm text-slate-700 dark:text-slate-300">
        <li>{t('payments.page.steps.transfer')}</li>
        <li>{t('payments.page.steps.claim')}</li>
        <li>{t('payments.page.steps.check')}</li>
      </ol>
      <p className="text-sm">
        <Link to="/refunds" className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
          {t('legal.paymentLink')}
        </Link>
      </p>

      {payment.claimed_at ? (
        <Notice kind="info">{t('payments.page.claimed')}</Notice>
      ) : (
        <form className="space-y-3" onSubmit={(event) => void claim(event)}>
          <div className="space-y-1">
            <label htmlFor="field-last4" className="block text-sm font-medium">
              {t('payments.page.last4')}
            </label>
            <input
              id="field-last4"
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              value={last4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, ''))}
              aria-describedby="field-last4-hint"
              className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <p id="field-last4-hint" className="text-xs text-slate-500 dark:text-slate-400">
              {t('payments.page.last4Hint')}
            </p>
          </div>
          {error ? <Notice kind="error">{t(error)}</Notice> : null}
          <SubmitButton busy={busy} label={t('payments.page.claim')} busyLabel={t('auth.working')} />
        </form>
      )}

      <button type="button" onClick={() => void cancel()} className={LINK}>
        {t('payments.page.cancel')}
      </button>
    </div>
  )
}

export function PaymentPage() {
  const { t, i18n } = useTranslation()
  const { id = '' } = useParams()
  const status = useAuthStore((state) => state.status)
  const [payment, setPayment] = useState<Payment | null>(null)
  const [missing, setMissing] = useState(false)

  const load = useCallback(() => {
    paymentsApi
      .get(id)
      .then((found) => {
        setPayment(found)
        // A confirmed payment changes what the user may use.
        if (found.status === 'paid') void useAccessStore.getState().load()
      })
      .catch(() => setMissing(true))
  }, [id])

  useEffect(() => {
    if (status === 'signed-in') load()
  }, [status, load])

  const waiting = payment?.status === 'pending'
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [waiting, load])

  if (status === 'unknown') return <p className="mt-10 text-center text-sm">{t('auth.working')}</p>
  if (status === 'anonymous') return <Navigate to={`/signin?next=/payments/${id}`} replace />

  const language = i18n.language
  let body
  if (missing) body = <Notice kind="error">{t('payments.page.notFound')}</Notice>
  else if (!payment) body = <p className="text-sm">{t('payments.page.loading')}</p>
  else {
    const plan = localName(payment.plan, language)
    body = (
      <>
        <p className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{t('payments.page.plan', { plan, period: formatPeriod(payment.period_days, language, t) })}</span>
          <PaymentStatusBadge payment={payment} />
        </p>
        {payment.status === 'pending' ? (
          <Instructions payment={payment} onChange={setPayment} />
        ) : (
          <Notice kind={payment.status === 'paid' ? 'success' : 'info'}>
            {t(`payments.outcome.${payment.status}`, { plan })}
          </Notice>
        )}
      </>
    )
  }

  return (
    <AuthCard title={t('payments.page.title')}>
      {body}
      <Link to="/pricing" className={LINK}>
        {t('payments.page.toPlans')}
      </Link>
    </AuthCard>
  )
}
