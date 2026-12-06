import { sendJson } from '../api'
import type { Plan } from '../access/api'

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'canceled' | 'expired' | 'refunded'

export interface Card {
  number: string
  holder: string
  bank: string | null
}

export interface Payment {
  id: string
  status: PaymentStatus
  // In rials. A card transfer must send exactly this.
  amount: number
  currency: string
  plan: Pick<Plan, 'code' | 'name_en' | 'name_fa'>
  period_days: number
  created_at: string
  expires_at: string | null
  claimed_at: string | null
  paid_at: string | null
  // Where to send the money; only while the payment is waiting.
  card: Card | null
}

export interface AdminPayment extends Payment {
  user_email: string
  sender_card_last4: string | null
  reference_id: string | null
}

const PAYMENTS = '/api/v1/payments'
const ADMIN = '/api/v1/admin/payments'

export const paymentsApi = {
  open: (priceId: string) => sendJson<Payment>('POST', PAYMENTS, { price_id: priceId }),
  list: () => sendJson<Payment[]>('GET', PAYMENTS),
  get: (id: string) => sendJson<Payment>('GET', `${PAYMENTS}/${id}`),
  claim: (id: string, senderCardLast4: string | null) =>
    sendJson<Payment>('POST', `${PAYMENTS}/${id}/claim`, {
      sender_card_last4: senderCardLast4,
    }),
  cancel: (id: string) => sendJson<Payment>('POST', `${PAYMENTS}/${id}/cancel`),
}

export const adminApi = {
  payments: (amount?: number) =>
    sendJson<AdminPayment[]>('GET', amount === undefined ? ADMIN : `${ADMIN}?amount=${amount}`),
  confirm: (id: string, reference: string | null) =>
    sendJson<AdminPayment>('POST', `${ADMIN}/${id}/confirm`, { reference }),
  reject: (id: string) => sendJson<AdminPayment>('POST', `${ADMIN}/${id}/reject`),
}

// A card number in groups of four, as it is printed on the card.
export function groupCardNumber(number: string): string {
  return number.replace(/(\d{4})(?=\d)/g, '$1 ')
}
