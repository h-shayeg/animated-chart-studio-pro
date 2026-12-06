import { useState } from 'react'
import { useTranslation } from 'react-i18next'

// Copies a text to the clipboard and says so for a moment.
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused; the text is still on screen to copy by hand.
    }
  }

  return (
    <button
      type="button"
      aria-label={`${t('payments.page.copy')}: ${label}`}
      onClick={() => void copy()}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium transition hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
    >
      {copied ? t('payments.page.copied') : t('payments.page.copy')}
    </button>
  )
}
