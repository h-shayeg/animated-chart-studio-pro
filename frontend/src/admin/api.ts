import { sendJson } from '../api'
import type { AdminPayment, PaymentStatus } from '../payments/api'
import type { Usage } from '../projects/api'

export interface AdminUserRow {
  id: string
  email: string
  display_name: string | null
  role: 'user' | 'admin'
  is_active: boolean
  email_verified: boolean
  created_at: string
  last_login_at: string | null
  // The plan shown for the account now, and the end of its paid time.
  plan: string | null
  ends_at: string | null
}

export interface Paged<T> {
  items: T[]
  total: number
}

export interface AdminSubscription {
  id: string
  plan: string
  source: 'payment' | 'admin' | 'trial'
  status: 'active' | 'revoked'
  starts_at: string
  ends_at: string
  revoked_at: string | null
  reminded_at: string | null
}

export interface AuditEvent {
  id: string
  created_at: string
  action: string
  // Null for the command line or the system.
  actor_email: string | null
  target_type: string | null
  target_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
}

export interface AdminUserDetail extends AdminUserRow {
  locale: 'fa' | 'en'
  features: string[]
  usage: Usage
  subscriptions: AdminSubscription[]
  payments: AdminPayment[]
  events: AuditEvent[]
}

export interface AdminPrice {
  period_days: number
  amount: number
  toman: number
  is_active: boolean
}

export interface AdminPlan {
  code: string
  name_en: string
  name_fa: string
  is_public: boolean
  is_active: boolean
  max_projects: number | null
  max_storage_mb: number | null
  features: string[]
  prices: AdminPrice[]
}

export const PAGE_SIZE = 25
export const AUDIT_PAGE_SIZE = 50

const ADMIN = '/api/v1/admin'

function query(values: Record<string, string | number | null | undefined>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const consoleApi = {
  users: (q: string, offset = 0) =>
    sendJson<Paged<AdminUserRow>>(
      'GET',
      `${ADMIN}/users${query({ q: q.trim(), offset, limit: PAGE_SIZE })}`,
    ),
  user: (id: string) => sendJson<AdminUserDetail>('GET', `${ADMIN}/users/${id}`),
  updateUser: (id: string, changes: { role?: 'user' | 'admin'; is_active?: boolean }) =>
    sendJson<AdminUserDetail>('PATCH', `${ADMIN}/users/${id}`, changes),
  grant: (id: string, plan: string, days: number) =>
    sendJson<AdminUserDetail>('POST', `${ADMIN}/users/${id}/grant`, { plan, days }),
  revoke: (id: string, plan: string) =>
    sendJson<AdminUserDetail>('POST', `${ADMIN}/users/${id}/revoke`, { plan }),

  plans: () => sendJson<AdminPlan[]>('GET', `${ADMIN}/plans`),
  setPrice: (code: string, days: number, toman: number) =>
    sendJson<AdminPlan>('PUT', `${ADMIN}/plans/${code}/prices/${days}`, { toman }),
  priceOff: (code: string, days: number) =>
    sendJson<AdminPlan>('DELETE', `${ADMIN}/plans/${code}/prices/${days}`),

  paymentsWith: (status: PaymentStatus) =>
    sendJson<AdminPayment[]>('GET', `${ADMIN}/payments${query({ status })}`),
  refund: (id: string, reason: string | null) =>
    sendJson<AdminPayment>('POST', `${ADMIN}/payments/${id}/refund`, { reason }),

  audit: (action: string, target: string, offset = 0) =>
    sendJson<Paged<AuditEvent>>(
      'GET',
      `${ADMIN}/audit${query({ action, target: target.trim(), offset, limit: AUDIT_PAGE_SIZE })}`,
    ),
}

// The actions the audit log names, each with a text of its own on the page.
export const AUDIT_ACTIONS = [
  'payment.confirmed',
  'payment.rejected',
  'payment.refunded',
  'subscription.granted',
  'subscription.revoked',
  'user.role_changed',
  'user.activated',
  'user.deactivated',
  'price.set',
  'price.off',
] as const

// Whole numbers typed with Persian or Arabic digits and separators, as plain digits.
export function readNumber(text: string): number | null {
  const digits = text
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[\s,٬،]/g, '')
  return /^\d+$/.test(digits) ? Number(digits) : null
}
