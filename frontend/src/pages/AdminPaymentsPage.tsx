import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router'

import { localName } from '../access/api'
import { formatDateTime, formatPeriod, formatPrice, formatRials } from '../access/format'
import { useAuthStore } from '../auth/store'
import { Notice } from '../components/AuthForm'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { consoleApi } from '../admin/api'
import { adminErrorKey } from '../admin/errors'
import { ConfirmButton } from '../components/ConfirmButton'
import { adminApi, type AdminPayment, type PaymentStatus } from '../payments/api'
import { paymentErrorKey } from '../payments/errors'

type Message = { kind: 'error' | 'success'; key: string } | null
type Show = 'waiting' | Exclude<PaymentStatus, 'pending'>

const SHOW: Show[] = ['waiting', 'paid', 'refunded', 'failed', 'expired', 'canceled']

// Giving the money of a paid payment back: done at the bank, then recorded here.
function RefundForm({ payment, onDone }: { payment: AdminPayment; onDone: (key: string) => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refund = async () => {
    setError(null)
    try {
      await consoleApi.refund(payment.id, reason.trim() || null)
      onDone('admin.payments.refunded')
    } catch (failure) {
      setError(adminErrorKey(failure))
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs">
          {t('admin.payments.reason')}
          <input
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </label>
        <ConfirmButton
          label={t('admin.payments.refund')}
          question={t('admin.payments.refundConfirm')}
          confirmLabel={t('admin.payments.refund')}
          onConfirm={refund}
        />
      </div>
      {error ? <Notice kind="error">{t(error)}</Notice> : null}
    </div>
  )
}

function PaymentRow({ payment, onDone }: { payment: AdminPayment; onDone: (key: string) => void }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const act = async (action: 'confirm' | 'reject') => {
    setBusy(true)
    setError(null)
    try {
      if (action === 'confirm') await adminApi.confirm(payment.id, reference.trim() || null)
      else await adminApi.reject(payment.id)
      onDone(action === 'confirm' ? 'payments.admin.confirmed' : 'payments.admin.rejected')
    } catch (failure) {
      setError(paymentErrorKey(failure, 'admin'))
      setBusy(false)
    }
  }

  return (
    <li
      className="space-y-3 rounded-xl border border-slate-200 bg-white/80 p-4 dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-lg font-bold">
          {formatPrice(payment.amount, language, t)}{' '}
          <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
            ({formatRials(payment.amount, language, t)})
          </span>
        </p>
        <PaymentStatusBadge payment={payment} />
      </div>
      <dl className="grid gap-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-slate-500 dark:text-slate-400">{t('payments.admin.buyer')}: </dt>
          <dd className="inline" dir="ltr">
            {payment.user_email}
          </dd>
        </div>
        <div>
          <dt className="inline text-slate-500 dark:text-slate-400">{t('payments.admin.plan')}: </dt>
          <dd className="inline">
            {localName(payment.plan, language)}, {formatPeriod(payment.period_days, language, t)}
          </dd>
        </div>
        <div>
          <dt className="inline text-slate-500 dark:text-slate-400">{t('payments.admin.opened')}: </dt>
          <dd className="inline">{formatDateTime(payment.created_at, language)}</dd>
        </div>
        <div>
          <dt className="inline text-slate-500 dark:text-slate-400">{t('payments.admin.sent')}: </dt>
          <dd className="inline">
            {payment.claimed_at ? formatDateTime(payment.claimed_at, language) : t('payments.admin.notSent')}
            {payment.sender_card_last4 ? ` · ${t('payments.admin.card4')} ${payment.sender_card_last4}` : ''}
          </dd>
        </div>
      </dl>
      {payment.status === 'paid' ? <RefundForm payment={payment} onDone={onDone} /> : null}
      {payment.status === 'paid' || payment.status === 'refunded' ? null : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs">
            {t('payments.admin.reference')}
            <input
              dir="ltr"
              maxLength={64}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void act('confirm')}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {t('payments.admin.confirm')}
          </button>
          {payment.status === 'pending' || payment.status === 'expired' ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act('reject')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium disabled:opacity-60 dark:border-slate-700"
            >
              {t('payments.admin.reject')}
            </button>
          ) : null}
        </div>
      )}
      {error ? <Notice kind="error">{t(error)}</Notice> : null}
    </li>
  )
}

export function AdminPaymentsPage() {
  const { t } = useTranslation()
  const { user, status } = useAuthStore()
  const [payments, setPayments] = useState<AdminPayment[] | null>(null)
  const [search, setSearch] = useState('')
  const [searched, setSearched] = useState<number | null>(null)
  const [message, setMessage] = useState<Message>(null)
  const [show, setShow] = useState<Show>('waiting')
  const isAdmin = user?.role === 'admin'

  const load = useCallback((amount: number | null, which: Show) => {
    const request =
      amount !== null
        ? adminApi.payments(amount)
        : which === 'waiting'
          ? adminApi.payments()
          : consoleApi.paymentsWith(which)
    request
      .then(setPayments)
      .catch((failure: unknown) => setMessage({ kind: 'error', key: paymentErrorKey(failure, 'admin') }))
  }, [])

  useEffect(() => {
    if (isAdmin) load(null, 'waiting')
  }, [isAdmin, load])

  if (status === 'unknown') return <p className="mt-10 text-center text-sm">{t('auth.working')}</p>
  if (!isAdmin) return <Navigate to="/" replace />

  const find = (event: FormEvent) => {
    event.preventDefault()
    // The bank may write the amount with separators or Persian digits.
    const digits = search.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/\D/g, '')
    const amount = digits ? Number(digits) : null
    setSearched(amount)
    setMessage(null)
    load(amount, show)
  }

  const done = (key: string) => {
    setMessage({ kind: 'success', key })
    load(searched, show)
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 pt-8 pb-16">
      <section className="space-y-2">
        <h1 className="text-2xl font-bold">{t('payments.admin.title')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('payments.admin.intro')}</p>
      </section>
      <form className="flex flex-wrap items-end gap-2" onSubmit={find}>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          {t('payments.admin.search')}
          <input
            dir="ltr"
            inputMode="numeric"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </label>
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
          {t('payments.admin.find')}
        </button>
        {searched !== null ? (
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setSearched(null)
              setShow('waiting')
              load(null, 'waiting')
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
          >
            {t('payments.admin.showWaiting')}
          </button>
        ) : null}
      </form>
      <label className="flex items-center gap-2 text-sm">
        {t('admin.payments.show')}
        <select
          value={show}
          onChange={(event) => {
            const which = event.target.value as Show
            setShow(which)
            setSearch('')
            setSearched(null)
            setMessage(null)
            load(null, which)
          }}
          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          {SHOW.map((item) => (
            <option key={item} value={item}>
              {t(`admin.payments.statuses.${item}`)}
            </option>
          ))}
        </select>
      </label>
      {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
      {payments === null ? null : payments.length === 0 ? (
        <p className="text-sm">
          {searched !== null
            ? t('payments.admin.noMatch')
            : show === 'waiting'
              ? t('payments.admin.none')
              : t('admin.payments.noneWithStatus')}
        </p>
      ) : (
        <ul className="space-y-3">
          {payments.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} onDone={done} />
          ))}
        </ul>
      )}
    </main>
  )
}
