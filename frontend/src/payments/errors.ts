import { ApiError } from '../api'

// What the request was: opening a payment, acting on one, or an admin action.
export type PaymentAction = 'open' | 'act' | 'admin'

// The text key that explains a failed payment request, in the page's language.
export function paymentErrorKey(error: unknown, action: PaymentAction): string {
  if (!(error instanceof ApiError)) return 'auth.errors.network'
  const { status, message } = error
  if (status === 401) return 'auth.errors.signedOut'
  if (status === 429) return 'auth.errors.tooMany'
  if (status === 503) {
    // Both refusals are 503; the server's message tells them apart.
    return message.startsWith('Too many') ? 'payments.errors.busy' : 'payments.errors.closed'
  }
  if (status === 403) {
    return action === 'admin' ? 'payments.errors.notAdmin' : 'payments.errors.emailNotVerified'
  }
  if (status === 409) {
    return action === 'open' ? 'payments.errors.tooMany' : 'payments.errors.notWaiting'
  }
  return 'auth.errors.unknown'
}
