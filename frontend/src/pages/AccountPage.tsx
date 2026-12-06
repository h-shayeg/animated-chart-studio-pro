import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useSearchParams } from 'react-router'

import { localName } from '../access/api'
import { formatDate, formatPrice } from '../access/format'
import { useAccessStore } from '../access/store'
import { PASSWORD_MAX, PASSWORD_MIN, authApi, type Locale, type User } from '../auth/api'
import { authErrorKey } from '../auth/errors'
import { useAuthStore } from '../auth/store'
import { Field, Notice, SubmitButton } from '../components/AuthForm'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { UsageMeter } from '../components/UsageMeter'
import { paymentsApi, type Payment } from '../payments/api'
import { projectsApi, type Usage } from '../projects/api'

// The key of the text, not the text: it is translated when drawn, so it follows the language.
type Message = { kind: 'error' | 'success'; key: string } | null

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function EmailPanel({ user }: { user: User }) {
  const { t, i18n } = useTranslation()
  const [message, setMessage] = useState<Message>(null)
  const [busy, setBusy] = useState(false)
  const since = formatDate(user.created_at, i18n.language)

  const resend = async () => {
    setBusy(true)
    try {
      await authApi.resendVerification()
      setMessage({ kind: 'success', key: 'auth.account.resent' })
    } catch (failure) {
      setMessage({ kind: 'error', key: authErrorKey(failure, 'other') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={t('auth.fields.email')}>
      <p className="flex flex-wrap items-center gap-3">
        <span dir="ltr" className="font-medium">
          {user.email}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            user.email_verified
              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
          }`}
        >
          {user.email_verified ? t('auth.account.verified') : t('auth.account.notVerified')}
        </span>
      </p>
      <p className="text-sm text-slate-500 dark:text-slate-400">{t('auth.account.since', { date: since })}</p>
      {!user.email_verified ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void resend()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium disabled:opacity-60 dark:border-slate-700"
        >
          {t('auth.account.resend')}
        </button>
      ) : null}
      {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
    </Panel>
  )
}

function PlanPanel() {
  const { t, i18n } = useTranslation()
  const access = useAccessStore((state) => state.access)
  const [usage, setUsage] = useState<Usage | null>(null)
  const plan = access?.plan

  // The room the saved work takes depends on the plan, so it is asked again when that changes.
  useEffect(() => {
    let current = true
    projectsApi
      .usage()
      .then((found) => {
        if (current) setUsage(found)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [plan?.code])

  if (!plan) return null

  return (
    <Panel title={t('access.account.title')}>
      <p className="font-medium">{localName(plan, i18n.language)}</p>
      <p className="text-sm text-slate-600 dark:text-slate-400">
        {access.ends_at
          ? t('access.account.paidUntil', { date: formatDate(access.ends_at, i18n.language) })
          : t('access.account.free')}
      </p>
      {usage ? <UsageMeter usage={usage} /> : null}
      <div className="flex flex-wrap gap-4">
        <Link to="/pricing" className="text-sm font-medium text-indigo-600 underline dark:text-indigo-300">
          {t('access.account.seePlans')}
        </Link>
        <Link to="/projects" className="text-sm font-medium text-indigo-600 underline dark:text-indigo-300">
          {t('projects.nav.projects')}
        </Link>
      </div>
    </Panel>
  )
}

function PaymentsPanel() {
  const { t, i18n } = useTranslation()
  const [payments, setPayments] = useState<Payment[] | null>(null)

  useEffect(() => {
    paymentsApi
      .list()
      .then(setPayments)
      .catch(() => setPayments([]))
  }, [])

  if (payments === null) return null
  return (
    <Panel title={t('payments.account.title')}>
      {payments.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('payments.account.none')}</p>
      ) : (
        <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
          {payments.map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {formatDate(payment.created_at, i18n.language)} · {localName(payment.plan, i18n.language)} ·{' '}
                {formatPrice(payment.amount, i18n.language, t)}
              </span>
              <span className="flex items-center gap-3">
                <PaymentStatusBadge payment={payment} />
                <Link to={`/payments/${payment.id}`} className="text-indigo-600 underline dark:text-indigo-300">
                  {t('payments.account.open')}
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function ProfilePanel({ user }: { user: User }) {
  const { t } = useTranslation()
  const setUser = useAuthStore((state) => state.setUser)
  const [name, setName] = useState(user.display_name ?? '')
  const [locale, setLocale] = useState<Locale>(user.locale)
  const [message, setMessage] = useState<Message>(null)
  const [busy, setBusy] = useState(false)
  // When the account changes elsewhere (the language button in the header), the form shows the
  // new values, so saving it does not put the old ones back.
  const [shown, setShown] = useState(user)
  if (shown !== user) {
    setShown(user)
    setName(user.display_name ?? '')
    setLocale(user.locale)
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      setUser(await authApi.updateProfile({ display_name: name.trim() || null, locale }))
      setMessage({ kind: 'success', key: 'auth.account.saved' })
    } catch (failure) {
      setMessage({ kind: 'error', key: authErrorKey(failure, 'other') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={t('auth.account.profile')}>
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        <Field
          label={t('auth.fields.displayName')}
          name="display_name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="space-y-1">
          <label htmlFor="field-locale" className="block text-sm font-medium">
            {t('auth.fields.language')}
          </label>
          <select
            id="field-locale"
            value={locale}
            onChange={(event) => setLocale(event.target.value === 'en' ? 'en' : 'fa')}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="fa">{t('auth.languages.fa')}</option>
            <option value="en">{t('auth.languages.en')}</option>
          </select>
        </div>
        {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
        <SubmitButton busy={busy} label={t('auth.account.save')} busyLabel={t('auth.working')} />
      </form>
    </Panel>
  )
}

function PasswordPanel() {
  const { t } = useTranslation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [message, setMessage] = useState<Message>(null)
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await authApi.changePassword(current, next)
      setCurrent('')
      setNext('')
      setMessage({ kind: 'success', key: 'auth.account.passwordChanged' })
    } catch (failure) {
      setMessage({ kind: 'error', key: authErrorKey(failure, 'changePassword') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel title={t('auth.account.password')}>
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        <Field
          label={t('auth.fields.currentPassword')}
          name="current_password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
        <Field
          label={t('auth.fields.newPassword')}
          hint={t('auth.passwordHint')}
          name="new_password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
        <SubmitButton busy={busy} label={t('auth.account.changePassword')} busyLabel={t('auth.working')} />
      </form>
    </Panel>
  )
}

export function AccountPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const { user, status } = useAuthStore()

  if (status === 'unknown') return <p className="mt-10 text-center text-sm">{t('auth.working')}</p>
  if (!user) return <Navigate to="/signin?next=/account" replace />

  return (
    <div className="mx-auto mt-8 max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">{t('auth.account.title')}</h1>
      {params.get('welcome') ? <Notice kind="info">{t('auth.account.welcome')}</Notice> : null}
      <EmailPanel user={user} />
      <PlanPanel />
      <PaymentsPanel />
      <ProfilePanel key={user.id} user={user} />
      <PasswordPanel />
    </div>
  )
}
