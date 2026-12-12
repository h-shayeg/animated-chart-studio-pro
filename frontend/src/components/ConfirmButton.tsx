import { useState } from 'react'
import { useTranslation } from 'react-i18next'

interface ConfirmButtonProps {
  label: string
  // The question asked before the action, such as "Delete this file?".
  question: string
  onConfirm: () => void | Promise<unknown>
  disabled?: boolean
  // The text of the button that confirms; "Yes, delete" by default.
  confirmLabel?: string
}

const BUTTON =
  'rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium transition disabled:opacity-60 dark:border-slate-700'

// A button for an action that cannot be undone: it asks first, in place, without a pop-up.
export function ConfirmButton({
  label,
  question,
  onConfirm,
  disabled = false,
  confirmLabel,
}: ConfirmButtonProps) {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!asking) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setAsking(true)}
        className={`${BUTTON} text-rose-700 hover:border-rose-400 dark:text-rose-300`}
      >
        {label}
      </button>
    )
  }
  return (
    <span role="group" aria-label={question} className="inline-flex flex-wrap items-center gap-2">
      <span className="text-xs">{question}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void Promise.resolve(onConfirm()).finally(() => {
            setBusy(false)
            setAsking(false)
          })
        }}
        className={`${BUTTON} border-rose-500 bg-rose-600 text-white`}
      >
        {confirmLabel ?? t('projects.actions.confirmDelete')}
      </button>
      <button type="button" disabled={busy} onClick={() => setAsking(false)} className={BUTTON}>
        {t('projects.actions.cancel')}
      </button>
    </span>
  )
}
