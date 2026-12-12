import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { localName } from '../access/api'
import { formatDate, formatDateTime, formatPeriod, formatPrice } from '../access/format'
import { consoleApi, readNumber, type AdminPlan, type AdminUserDetail } from '../admin/api'
import { adminErrorKey } from '../admin/errors'
import { actionLabel, detailsText } from '../admin/format'
import { useAuthStore } from '../auth/store'
import { Notice } from '../components/AuthForm'
import { ConfirmButton } from '../components/ConfirmButton'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { BUTTON, CARD, Facts, INPUT, PRIMARY } from '../components/ProjectParts'
import { UsageMeter } from '../components/UsageMeter'

type Message = { kind: 'error' | 'success'; key: string; values?: Record<string, string> } | null

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${CARD} space-y-3`}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function GrantForm({
  plans,
  onGrant,
}: {
  plans: AdminPlan[]
  onGrant: (plan: string, days: number) => void
}) {
  const { t, i18n } = useTranslation()
  const choices = plans.filter((plan) => plan.code !== 'free')
  const [plan, setPlan] = useState(choices[0]?.code ?? '')
  const [days, setDays] = useState('30')
  const count = readNumber(days)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (plan && count) onGrant(plan, count)
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <span className="w-full text-sm font-medium">{t('admin.user.grantTitle')}</span>
      <label className="flex flex-col gap-1 text-sm">
        {t('admin.user.plan')}
        <select value={plan} onChange={(event) => setPlan(event.target.value)} className={INPUT}>
          {choices.map((item) => (
            <option key={item.code} value={item.code}>
              {localName(item, i18n.language)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t('admin.user.days')}
        <input
          inputMode="numeric"
          dir="ltr"
          value={days}
          onChange={(event) => setDays(event.target.value)}
          className={`${INPUT} w-24`}
        />
      </label>
      <button type="submit" disabled={!plan || !count} className={PRIMARY}>
        {t('admin.user.grant')}
      </button>
    </form>
  )
}

function UserContent({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const me = useAuthStore((state) => state.user)
  const [user, setUser] = useState<AdminUserDetail | null>(null)
  const [plans, setPlans] = useState<AdminPlan[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [message, setMessage] = useState<Message>(null)
  // When the account was last loaded, to tell which periods have not ended.
  const [loadedAt, setLoadedAt] = useState(0)

  useEffect(() => {
    let current = true
    Promise.all([consoleApi.user(id), consoleApi.plans()])
      .then(([found, catalog]) => {
        if (!current) return
        setUser(found)
        setPlans(catalog)
        setLoadedAt(Date.now())
      })
      .catch((failure: unknown) => {
        if (current) setProblem(adminErrorKey(failure))
      })
    return () => {
      current = false
    }
  }, [id])

  // Every change answers with the account as it is now.
  const act = useCallback(async (change: () => Promise<AdminUserDetail>, done: string) => {
    setMessage(null)
    try {
      setUser(await change())
      setLoadedAt(Date.now())
      setMessage({ kind: 'success', key: done })
    } catch (failure) {
      setMessage({ kind: 'error', key: adminErrorKey(failure) })
    }
  }, [])

  if (problem) return <Notice kind="error">{t(problem)}</Notice>
  if (!user) return <p className="text-center text-sm">{t('admin.user.loading')}</p>

  const self = me?.id === user.id
  const planName = (code: string) => {
    const found = plans.find((plan) => plan.code === code)
    return found ? localName(found, language) : code
  }
  // Plans with periods that have not ended can be taken back.
  const takeable = [
    ...new Set(
      user.subscriptions
        .filter((item) => item.status === 'active' && Date.parse(item.ends_at) > loadedAt)
        .map((item) => item.plan),
    ),
  ]

  return (
    <div className="space-y-6">
      <section className={`${CARD} space-y-3`}>
        <h1 dir="ltr" className="text-start text-2xl font-bold break-all">
          {user.email}
        </h1>
        <Facts
          items={[
            user.display_name,
            user.role === 'admin' ? t('admin.users.admin') : null,
            `${t('admin.users.plan')}: ${planName(user.plan ?? 'free')}`,
            user.ends_at ? `${t('admin.users.until')} ${formatDate(user.ends_at, language)}` : null,
            `${t('admin.users.joined')} ${formatDate(user.created_at, language)}`,
            `${t('admin.users.lastSignIn')} ${
              user.last_login_at
                ? formatDateTime(user.last_login_at, language)
                : t('admin.users.never')
            }`,
            `${t('admin.user.language')}: ${user.locale === 'fa' ? 'فارسی' : 'English'}`,
          ].filter(Boolean)}
        />
        {user.is_active ? null : <Notice kind="error">{t('admin.users.off')}</Notice>}
        {user.email_verified ? null : (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {t('admin.users.unverified')}
          </p>
        )}
        <p className="text-sm">
          <span className="text-slate-500 dark:text-slate-400">{t('admin.user.features')}: </span>
          {user.features.join(', ')}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={self}
            onClick={() =>
              void act(
                () =>
                  consoleApi.updateUser(user.id, {
                    role: user.role === 'admin' ? 'user' : 'admin',
                  }),
                'admin.user.roleChanged',
              )
            }
            className={BUTTON}
          >
            {user.role === 'admin' ? t('admin.user.makeUser') : t('admin.user.makeAdmin')}
          </button>
          {user.is_active ? (
            <ConfirmButton
              label={t('admin.user.switchOff')}
              question={t('admin.user.switchOffConfirm')}
              confirmLabel={t('admin.user.switchOff')}
              disabled={self}
              onConfirm={() =>
                act(
                  () => consoleApi.updateUser(user.id, { is_active: false }),
                  'admin.user.switched',
                )
              }
            />
          ) : (
            <button
              type="button"
              onClick={() =>
                void act(
                  () => consoleApi.updateUser(user.id, { is_active: true }),
                  'admin.user.switched',
                )
              }
              className={BUTTON}
            >
              {t('admin.user.switchOn')}
            </button>
          )}
        </div>
        {message ? <Notice kind={message.kind}>{t(message.key)}</Notice> : null}
      </section>

      <Section title={t('admin.user.usage')}>
        <UsageMeter usage={user.usage} />
      </Section>

      <Section title={t('admin.user.periods')}>
        <GrantForm
          plans={plans}
          onGrant={(plan, days) =>
            void act(() => consoleApi.grant(user.id, plan, days), 'admin.user.granted')
          }
        />
        {takeable.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {takeable.map((code) => (
              <ConfirmButton
                key={code}
                label={t('admin.user.revoke', { plan: planName(code) })}
                question={t('admin.user.revokeConfirm', { plan: planName(code) })}
                confirmLabel={t('admin.user.revoke', { plan: planName(code) })}
                onConfirm={() => act(() => consoleApi.revoke(user.id, code), 'admin.user.revoked')}
              />
            ))}
          </div>
        ) : null}
        {user.subscriptions.length === 0 ? (
          <p className="text-sm">{t('admin.user.noPeriods')}</p>
        ) : (
          <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {user.subscriptions.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{planName(item.plan)}</span>
                <Facts
                  items={[
                    t('admin.user.period', {
                      from: formatDate(item.starts_at, language),
                      to: formatDate(item.ends_at, language),
                    }),
                    t(`admin.user.source.${item.source}`),
                    t(`admin.user.status.${item.status}`),
                    ...(item.reminded_at
                      ? [t('admin.user.reminded', { date: formatDate(item.reminded_at, language) })]
                      : []),
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('admin.user.payments')}>
        {user.payments.length === 0 ? (
          <p className="text-sm">{t('admin.user.noPayments')}</p>
        ) : (
          <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {user.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="font-medium">{formatPrice(payment.amount, language, t)}</span>
                <Facts
                  items={[
                    `${localName(payment.plan, language)}, ${formatPeriod(payment.period_days, language, t)}`,
                    formatDateTime(payment.created_at, language),
                  ]}
                />
                <PaymentStatusBadge payment={payment} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('admin.user.events')}>
        {user.events.length === 0 ? (
          <p className="text-sm">{t('admin.user.noEvents')}</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {user.events.map((event) => (
              <li key={event.id}>
                <span className="font-medium">{actionLabel(event.action, t)}</span>{' '}
                <Facts
                  items={[
                    event.actor_email ?? t('admin.audit.commandLine'),
                    formatDateTime(event.created_at, language),
                    detailsText(event.details),
                  ].filter(Boolean)}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}

export function AdminUserPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 pt-6 pb-16">
      <Link
        to="/admin/users"
        className="text-sm text-indigo-700 hover:underline dark:text-indigo-300"
      >
        <span aria-hidden="true" className="inline-block rtl:rotate-180">
          ←
        </span>{' '}
        {t('admin.user.back')}
      </Link>
      <UserContent key={id} id={id} />
    </main>
  )
}
