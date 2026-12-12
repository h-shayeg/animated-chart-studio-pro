import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'

import { useAccessStore } from './access/store'
import { useAuthStore } from './auth/store'
import { Footer } from './components/Footer'
import { Header } from './components/Header'
import { AccountPage } from './pages/AccountPage'
import { ContactPage, LegalPage } from './pages/LegalPage'
import { AdminLayout } from './components/AdminLayout'
import { AdminAuditPage } from './pages/AdminAuditPage'
import { AdminPaymentsPage } from './pages/AdminPaymentsPage'
import { AdminPlansPage } from './pages/AdminPlansPage'
import { AdminUserPage } from './pages/AdminUserPage'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage'
import { PaymentPage } from './pages/PaymentPage'
import { PricingPage } from './pages/PricingPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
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

  // What the user may use depends on who is signed in, so it is asked again whenever that
  // changes: signing in, signing out, or a page that changes the account.
  const who = useAuthStore((state) => (state.status === 'unknown' ? null : (state.user?.id ?? '')))
  useEffect(() => {
    if (who !== null) void useAccessStore.getState().load()
  }, [who])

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
        <Route path="pricing" element={<PricingPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:id" element={<ProjectPage />} />
        <Route path="payments/:id" element={<PaymentPage />} />
        <Route path="terms" element={<LegalPage page="terms" />} />
        <Route path="privacy" element={<LegalPage page="privacy" />} />
        <Route path="refunds" element={<LegalPage page="refunds" />} />
        <Route path="contact" element={<ContactPage />} />
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="payments" replace />} />
          <Route path="payments" element={<AdminPaymentsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="users/:id" element={<AdminUserPage />} />
          <Route path="plans" element={<AdminPlansPage />} />
          <Route path="audit" element={<AdminAuditPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Footer />
    </div>
  )
}
