import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { PASSWORD_MAX, PASSWORD_MIN, authApi } from '../auth/api'
import { authErrorKey } from '../auth/errors'
import { useAuthStore } from '../auth/store'
import { AuthCard, Field, LINK_CLASS, Notice, SubmitButton } from '../components/AuthForm'

// Opened from the link in the "choose a new password" email: /reset-password?token=...
export function ResetPasswordPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const token = params.get('token')
  const setUser = useAuthStore((state) => state.setUser)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!token) return
    if (password !== repeat) {
      setError('auth.reset.mismatch')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await authApi.resetPassword(token, password)
      // Every browser is signed out by a new password, this one too.
      setUser(null)
      setDone(true)
    } catch (failure) {
      setError(authErrorKey(failure, 'link'))
    } finally {
      setBusy(false)
    }
  }

  let body
  if (!token) {
    body = <Notice kind="error">{t('auth.reset.missing')}</Notice>
  } else if (done) {
    body = (
      <>
        <Notice kind="success">{t('auth.reset.done')}</Notice>
        <Link to="/signin" className={`text-sm ${LINK_CLASS}`}>
          {t('auth.reset.signIn')}
        </Link>
      </>
    )
  } else {
    body = (
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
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
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <Field
          label={t('auth.fields.confirmPassword')}
          name="repeat_password"
          type="password"
          autoComplete="new-password"
          dir="ltr"
          required
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
        />
        {error ? <Notice kind="error">{t(error)}</Notice> : null}
        <SubmitButton busy={busy} label={t('auth.reset.submit')} busyLabel={t('auth.working')} />
      </form>
    )
  }

  return <AuthCard title={t('auth.reset.title')}>{body}</AuthCard>
}
