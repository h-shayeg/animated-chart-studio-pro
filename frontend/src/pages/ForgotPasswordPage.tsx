import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { authApi } from '../auth/api'
import { authErrorKey } from '../auth/errors'
import { AuthCard, Field, LINK_CLASS, Notice, SubmitButton } from '../components/AuthForm'

export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await authApi.forgotPassword(email)
      setSent(true)
    } catch (failure) {
      setError(authErrorKey(failure, 'other'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('auth.forgot.title')}>
      {sent ? (
        <Notice kind="success">{t('auth.forgot.sent')}</Notice>
      ) : (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('auth.forgot.intro')}</p>
          <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
            <Field
              label={t('auth.fields.email')}
              name="email"
              type="email"
              autoComplete="email"
              dir="ltr"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            {error ? <Notice kind="error">{t(error)}</Notice> : null}
            <SubmitButton busy={busy} label={t('auth.forgot.submit')} busyLabel={t('auth.working')} />
          </form>
        </>
      )}
      <Link to="/signin" className={`text-sm ${LINK_CLASS}`}>
        {t('auth.forgot.back')}
      </Link>
    </AuthCard>
  )
}
