import { useTranslation } from 'react-i18next'

import type { Payment } from '../payments/api'

const COLOURS: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
  checking: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200',
  paid: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200',
}
const OTHER = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'

export function PaymentStatusBadge({ payment }: { payment: Payment }) {
  const { t } = useTranslation()
  // A waiting payment the buyer says is sent is being checked.
  const status = payment.status === 'pending' && payment.claimed_at ? 'checking' : payment.status
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COLOURS[status] ?? OTHER}`}>
      {t(`payments.status.${status}`)}
    </span>
  )
}
