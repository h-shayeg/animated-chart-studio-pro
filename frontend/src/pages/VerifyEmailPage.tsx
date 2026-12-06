import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { authApi } from '../auth/api'
import { authErrorKey } from '../auth/errors'
import { useAuthStore } from '../auth/store'
import { AuthCard, LINK_CLASS, Notice } from '../components/AuthForm'

type State = { kind: 'working' } | { kind: 'done' } | { kind: 'failed'; error: string }

// Opened from the link in the confirmation email: /verify-email?token=...
export function VerifyEmailPage() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const token = params.get('token')
  const [state, setState] = useState<State>(
    token ? { kind: 'working' } : { kind: 'failed', error: 'auth.reset.missing' },
  )
  // A token works once. React runs effects twice while developing, so the request is only
  // sent the first time.
  const sent = useRef(false)

  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    authApi
      .verifyEmail(token)
      .then((user) => {
        const current = useAuthStore.getState().user
        if (current?.id === user.id) useAuthStore.getState().setUser(user)
        setState({ kind: 'done' })
      })
      .catch((failure: unknown) => setState({ kind: 'failed', error: authErrorKey(failure, 'link') }))
  }, [token])

  return (
    <AuthCard title={t('auth.verify.title')}>
      {state.kind === 'working' ? <p className="text-sm">{t('auth.verify.working')}</p> : null}
      {state.kind === 'done' ? (
        <>
          <Notice kind="success">{t('auth.verify.done')}</Notice>
          <div className="flex gap-4 text-sm">
            <Link to="/" className={LINK_CLASS}>
              {t('auth.verify.toStudio')}
            </Link>
            <Link to="/account" className={LINK_CLASS}>
              {t('auth.verify.toAccount')}
            </Link>
          </div>
        </>
      ) : null}
      {state.kind === 'failed' ? <Notice kind="error">{t(state.error)}</Notice> : null}
    </AuthCard>
  )
}
