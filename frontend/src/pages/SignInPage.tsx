import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { authErrorKey } from '../auth/errors'
import { safeNext } from '../auth/next'
import { useAuthStore } from '../auth/store'
import { AuthCard, Field, LINK_CLASS, Notice, SubmitButton } from '../components/AuthForm'

export function SignInPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const signIn = useAuthStore((state) => state.signIn)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signIn(email, password)
      void navigate(safeNext(params.get('next')), { replace: true })
    } catch (failure) {
      setError(authErrorKey(failure, 'signIn'))
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('auth.signIn.title')}>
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
        <Field
          label={t('auth.fields.password')}
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <Notice kind="error">{t(error)}</Notice> : null}
        <SubmitButton busy={busy} label={t('auth.signIn.submit')} busyLabel={t('auth.working')} />
      </form>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link to="/forgot-password" className={LINK_CLASS}>
          {t('auth.signIn.forgot')}
        </Link>
        <span>
          {t('auth.signIn.noAccount')}{' '}
          <Link to="/signup" className={LINK_CLASS}>
            {t('auth.signIn.signUp')}
          </Link>
        </span>
      </div>
    </AuthCard>
  )
}
