import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { formatCount, formatDate, formatDateTime } from '../access/format'
import { CARD, Facts, INPUT, PRIMARY, ProblemNote, SignedIn } from '../components/ProjectParts'
import { UsageMeter } from '../components/UsageMeter'
import { projectsApi, type Project, type SavedAnalysis, type Usage } from '../projects/api'
import { formatBytes } from '../projects/format'
import { openAnalysisUrl } from '../projects/saved'

interface Loaded {
  usage: Usage
  projects: Project[]
  recent: SavedAnalysis[]
}

function NewProject({ onMade }: { onMade: (project: Project) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onMade(await projectsApi.create(name.trim()))
      setName('')
    } catch (failure) {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={t('projects.page.newName')}
          placeholder={t('projects.page.newName')}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          className={`${INPUT} min-w-0 flex-1`}
        />
        <button type="submit" disabled={busy || name.trim() === ''} className={PRIMARY}>
          {t('projects.page.create')}
        </button>
      </div>
      {error ? <ProblemNote error={error} /> : null}
    </form>
  )
}

function ProjectsContent() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const language = i18n.language
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    Promise.all([projectsApi.usage(), projectsApi.list(), projectsApi.recent()])
      .then(([usage, projects, recent]) => {
        if (current) setLoaded({ usage, projects, recent })
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p role="alert" className="text-center text-sm text-rose-600">
        {t('projects.page.failed')}
      </p>
    )
  }
  if (!loaded) return <p className="text-center text-sm">{t('projects.page.loading')}</p>

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <section className={`${CARD} space-y-4`}>
          <NewProject onMade={(project) => navigate(`/projects/${project.id}`)} />
          {loaded.projects.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">{t('projects.page.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {loaded.projects.map((project) => (
                <li
                  key={project.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <Link
                      to={`/projects/${project.id}`}
                      className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                    >
                      {project.name}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('projects.project.summary', {
                        files: formatCount(project.dataset_count, language),
                        analyses: formatCount(project.analysis_count, language),
                        size: formatBytes(project.size_bytes, language, t),
                      })}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {t('projects.project.updated', {
                      date: formatDate(project.updated_at, language),
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="space-y-6">
        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">{t('projects.usage.title')}</h2>
          <UsageMeter usage={loaded.usage} />
        </section>
        <section className={`${CARD} space-y-3`}>
          <h2 className="font-semibold">{t('projects.page.recent')}</h2>
          {loaded.recent.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t('projects.page.recentEmpty')}
            </p>
          ) : (
            <ul className="space-y-3">
              {loaded.recent.map((analysis) => (
                <li key={analysis.id} className="space-y-0.5 text-sm">
                  <Link
                    to={openAnalysisUrl(analysis.id)}
                    className="font-medium text-indigo-700 hover:underline dark:text-indigo-300"
                  >
                    {analysis.name}
                  </Link>
                  <Facts
                    className="block"
                    items={[
                      t(`spectra.tabs.${analysis.tool}`),
                      analysis.project_name,
                      formatDateTime(analysis.updated_at, language),
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  )
}

export function ProjectsPage() {
  const { t } = useTranslation()
  return (
    <SignedIn next="/projects">
      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6 pb-16">
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">{t('projects.page.title')}</h1>
          <p className="text-slate-600 dark:text-slate-400">{t('projects.page.intro')}</p>
        </header>
        <ProjectsContent />
      </main>
    </SignedIn>
  )
}
