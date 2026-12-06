import { sendJson } from '../api'

export type Locale = 'en' | 'fa'

// The same limits as the server's.
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

export interface User {
  id: string
  email: string
  display_name: string | null
  locale: Locale
  role: 'user' | 'admin'
  email_verified: boolean
  created_at: string
}

export interface SignUpData {
  email: string
  password: string
  display_name?: string
  locale: Locale
}

export interface ProfileChanges {
  display_name?: string | null
  locale?: Locale
}

const AUTH = '/api/v1/auth'

export const authApi = {
  me: () => sendJson<User>('GET', `${AUTH}/me`),
  register: (data: SignUpData) => sendJson<User>('POST', `${AUTH}/register`, data),
  login: (email: string, password: string) =>
    sendJson<User>('POST', `${AUTH}/login`, { email, password }),
  logout: () => sendJson<void>('POST', `${AUTH}/logout`),
  updateProfile: (changes: ProfileChanges) => sendJson<User>('PATCH', `${AUTH}/me`, changes),
  changePassword: (currentPassword: string, newPassword: string) =>
    sendJson<void>('POST', `${AUTH}/password`, {
      current_password: currentPassword,
      new_password: newPassword,
    }),
  verifyEmail: (token: string) => sendJson<User>('POST', `${AUTH}/verify-email`, { token }),
  resendVerification: () => sendJson<{ detail: string }>('POST', `${AUTH}/verify-email/resend`),
  forgotPassword: (email: string) =>
    sendJson<{ detail: string }>('POST', `${AUTH}/password/forgot`, { email }),
  resetPassword: (token: string, newPassword: string) =>
    sendJson<void>('POST', `${AUTH}/password/reset`, { token, new_password: newPassword }),
}
