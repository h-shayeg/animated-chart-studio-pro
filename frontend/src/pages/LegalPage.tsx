import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { formatCount, formatDate } from '../access/format'
import { Notice } from '../components/AuthForm'
import type { Language } from '../i18n'
import { fillLegal, LEGAL, LEGAL_PAGES, LEGAL_UPDATED, type LegalPageId } from '../legal/content'
import { useSite, type Seller } from '../site/api'

const LINK = 'font-medium text-indigo-600 hover:underline dark:text-indigo-400'

function Frame({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-3xl space-y-8 px-4 pt-8 pb-16">{children}</main>
}

// The seller's details, each where it is set.
function ContactDetails({ seller }: { seller: Seller }) {
  const { t } = useTranslation()
  const rows: [string, ReactNode][] = []
  if (seller.name) rows.push([t('legal.contact.name'), seller.name])
  if (seller.email) {
    rows.push([
      t('legal.contact.email'),
      <a key="email" href={`mailto:${seller.email}`} className={LINK} dir="ltr">
        {seller.email}
      </a>,
    ])
  }
  if (seller.phone) {
    rows.push([
      t('legal.contact.phone'),
      <a
        key="phone"
        href={`tel:${seller.phone.replace(/[^0-9+]/g, '')}`}
        className={LINK}
        dir="ltr"
      >
        {seller.phone}
      </a>,
    ])
  }
  if (seller.address) rows.push([t('legal.contact.address'), seller.address])

  if (rows.length === 0) {
    return <p className="text-slate-600 dark:text-slate-400">{t('legal.contact.unset')}</p>
  }
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-semibold">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ContactSection({ seller }: { seller: Seller }) {
  const { t } = useTranslation()
  return (
    <section
      aria-labelledby="contact"
      className="space-y-3 rounded-2xl border border-slate-200 bg-white/70 p-6 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <h2 id="contact" className="text-xl font-bold">
        {t('legal.contact.title')}
      </h2>
      <p className="text-slate-600 dark:text-slate-400">{t('legal.contact.intro')}</p>
      <ContactDetails seller={seller} />
    </section>
  )
}

// The terms of use, the privacy policy or the refund policy, with the seller's name and the
// refund period from the server.
export function LegalPage({ page }: { page: LegalPageId }) {
  const { t, i18n } = useTranslation()
  const language: Language = i18n.language === 'fa' ? 'fa' : 'en'
  const site = useSite()

  if (site.kind === 'loading') {
    return (
      <Frame>
        <p className="text-slate-600 dark:text-slate-400">{t('legal.loading')}</p>
      </Frame>
    )
  }
  if (site.kind === 'failed') {
    return (
      <Frame>
        <Notice kind="error">{t('legal.failed')}</Notice>
      </Frame>
    )
  }

  const { seller, refund_days } = site.site
  const values = {
    seller: seller.name ?? t('legal.seller'),
    days: formatCount(refund_days, language),
  }
  const text = LEGAL[page][language]

  return (
    <Frame>
      <article className="space-y-6 leading-7">
        <header className="space-y-2">
          <h1 className="text-3xl font-extrabold">{text.title}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('legal.updated', { date: formatDate(LEGAL_UPDATED, language) })}
          </p>
        </header>
        <p>{fillLegal(text.intro, values)}</p>
        {text.sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-xl font-bold">{fillLegal(section.heading, values)}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph}>{fillLegal(paragraph, values)}</p>
            ))}
          </section>
        ))}
      </article>
      <ContactSection seller={seller} />
      <nav aria-label={t('legal.seeAlso')} className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{t('legal.seeAlso')}:</span>
        {LEGAL_PAGES.filter((other) => other !== page).map((other) => (
          <Link key={other} to={`/${other}`} className={LINK}>
            {LEGAL[other][language].title}
          </Link>
        ))}
      </nav>
    </Frame>
  )
}

// How to reach the seller.
export function ContactPage() {
  const { t } = useTranslation()
  const site = useSite()

  return (
    <Frame>
      <h1 className="text-3xl font-extrabold">{t('legal.contact.title')}</h1>
      {site.kind === 'loading' ? (
        <p className="text-slate-600 dark:text-slate-400">{t('legal.loading')}</p>
      ) : site.kind === 'failed' ? (
        <Notice kind="error">{t('legal.failed')}</Notice>
      ) : (
        <>
          <p className="text-slate-600 dark:text-slate-400">{t('legal.contact.intro')}</p>
          <ContactDetails seller={site.site.seller} />
        </>
      )}
    </Frame>
  )
}
