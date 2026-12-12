import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { PASSWORD_MAX, PASSWORD_MIN, type Locale } from '../auth/api'
import { authErrorKey } from '../auth/errors'
import { useAuthStore } from '../auth/store'
import { AuthCard, Field, LINK_CLASS, Notice, SubmitButton } from '../components/AuthForm'

export function SignUpPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const signUp = useAuthStore((state) => state.signUp)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      // Emails are written in the language the page is in when the account is made.
      const locale: Locale = i18n.language === 'fa' ? 'fa' : 'en'
      await signUp({ email, password, display_name: name.trim() || undefined, locale })
      void navigate('/account?welcome=1', { replace: true })
    } catch (failure) {
      setError(authErrorKey(failure, 'signUp'))
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('auth.signUp.title')}>
      <p className="text-sm text-slate-600 dark:text-slate-400">{t('auth.signUp.intro')}</p>
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        <Field
          label={t('auth.fields.displayName')}
          name="display_name"
          autoComplete="name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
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
          hint={t('auth.passwordHint')}
          name="password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? <Notice kind="error">{t(error)}</Notice> : null}
        <SubmitButton busy={busy} label={t('auth.signUp.submit')} busyLabel={t('auth.working')} />
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {t('legal.signUpNote.before')}
          <Link to="/terms" className={LINK_CLASS}>
            {t('legal.signUpNote.terms')}
          </Link>
          {t('legal.signUpNote.and')}
          <Link to="/privacy" className={LINK_CLASS}>
            {t('legal.signUpNote.privacy')}
          </Link>
          {t('legal.signUpNote.after')}
        </p>
      </form>
      <p className="text-sm">
        {t('auth.signUp.haveAccount')}{' '}
        <Link to="/signin" className={LINK_CLASS}>
          {t('auth.signUp.signIn')}
        </Link>
      </p>
    </AuthCard>
  )
}
