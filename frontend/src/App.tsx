import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'

import { useAuthStore } from './auth/store'
import { Header } from './components/Header'
import { AccountPage } from './pages/AccountPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { SignInPage } from './pages/SignInPage'
import { SignUpPage } from './pages/SignUpPage'
import { StudioPage } from './pages/StudioPage'
import { VerifyEmailPage } from './pages/VerifyEmailPage'

// The frame of every page and the list of pages. The router itself is set up in main.tsx
// (and by the tests), so the pages can be shown at any address.
export default function App() {
  useEffect(() => {
    void useAuthStore.getState().load()
  }, [])

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-50 via-white to-indigo-50 text-slate-900 dark:from-slate-950 dark:via-slate-950 dark:to-indigo-950 dark:text-slate-100">
      <Header />
      <Routes>
        <Route index element={<StudioPage />} />
        <Route path="signin" element={<SignInPage />} />
        <Route path="signup" element={<SignUpPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        {/* The two pages opened from links in emails. */}
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
