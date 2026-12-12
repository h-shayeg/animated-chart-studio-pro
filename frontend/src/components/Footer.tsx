import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

const LINK =
  'text-slate-600 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400'

// At the foot of every page: the terms, privacy and refund pages, and how to reach the seller.
export function Footer() {
  const { t } = useTranslation()
  return (
    <footer className="border-t border-slate-200 px-4 py-6 text-sm dark:border-slate-800">
      <nav
        aria-label={t('legal.footer.label')}
        className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-6 gap-y-2"
      >
        <Link to="/terms" className={LINK}>
          {t('legal.footer.terms')}
        </Link>
        <Link to="/privacy" className={LINK}>
          {t('legal.footer.privacy')}
        </Link>
        <Link to="/refunds" className={LINK}>
          {t('legal.footer.refunds')}
        </Link>
        <Link to="/contact" className={LINK}>
          {t('legal.footer.contact')}
        </Link>
      </nav>
      <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-500" dir="ltr">
        © {t('legal.footer.name')}
      </p>
    </footer>
  )
}
