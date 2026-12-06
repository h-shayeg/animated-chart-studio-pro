import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { ApiError } from '../api'
import { formatCount, formatDate, formatDateTime } from '../access/format'
import { ConfirmButton } from '../components/ConfirmButton'
import {
  BUTTON,
  CARD,
  Facts,
  INPUT,
  PRIMARY,
  ProblemNote,
  SignedIn,
} from '../components/ProjectParts'
import { FILE_ACCEPT } from '../fileTypes'
import {
  SAVABLE_TOOLS,
  fileUrl,
  projectsApi,
  type ProjectDetail,
  type SavedAnalysis,
  type SavedDataset,
} from '../projects/api'
import { formatBytes } from '../projects/format'
import { openAnalysisUrl, openDatasetUrl } from '../projects/saved'

const SMALL =
  'rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium transition hover:border-indigo-400 dark:border-slate-700'

function EditProject({ project, onDone }: { project: ProjectDetail; onDone: () => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await projectsApi.update(project.id, {
        name: name.trim(),
        description: description.trim() || null,
      })
      onDone()
    } catch (failure) {
      setError(failure)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t('projects.project.name')}</span>
        <input
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          className={`${INPUT} w-full`}
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t('projects.project.description')}</span>
        <textarea
          value={description}
          maxLength={2000}
          rows={3}
          onChange={(event) => setDescription(event.target.value)}
          className={`${INPUT} w-full`}
        />
      </label>
      {error ? <ProblemNote error={error} /> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={busy || name.trim() === ''} className={PRIMARY}>
          {t('projects.project.save')}
        </button>
        <button type="button" onClick={onDone} className={BUTTON}>
          {t('projects.project.cancel')}
        </button>
      </div>
    </form>
  )
}

function AddFile({ projectId, onAdded }: { projectId: string; onAdded: () => void }) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const [header, setHeader] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      await projectsApi.upload(projectId, file, header)
      onAdded()
    } catch (failure) {
      setError(failure)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept={FILE_ACCEPT}
          aria-label={t('projects.files.add')}
          onChange={(event) => void onPick(event)}
          className="sr-only"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className={PRIMARY}
        >
          {busy ? t('projects.files.adding') : t('projects.files.add')}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={header}
            onChange={(event) => setHeader(event.target.checked)}
          />
          {t('projects.files.header')}
        </label>
      </div>
      {error ? <ProblemNote error={error} /> : null}
    </div>
  )
}

function FileRow({ dataset, onChanged }: { dataset: SavedDataset; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const [error, setError] = useState<unknown>(null)

  const remove = async () => {
    try {
      await projectsApi.removeDataset(dataset.id)
      onChanged()
    } catch (failure) {
      setError(failure)
    }
  }

  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span dir="auto" className="font-medium break-all">
          {dataset.filename}
        </span>
        <Facts
          items={[
            t('projects.files.rows', { n: formatCount(dataset.row_count, language) }),
            formatBytes(dataset.size_bytes, language, t),
            formatDate(dataset.created_at, language),
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {SAVABLE_TOOLS.map((tool) => (
          <Link key={tool} to={openDatasetUrl(dataset.id, tool)} className={SMALL}>
            {t('projects.files.openIn', { tool: t(`spectra.tabs.${tool}`) })}
          </Link>
        ))}
        <a href={fileUrl(dataset.id)} download={dataset.filename} className={SMALL}>
          {t('projects.files.download')}
        </a>
        <ConfirmButton
          label={t('projects.actions.delete')}
          question={t('projects.files.deleteConfirm')}
          onConfirm={remove}
        />
      </div>
      {error ? <ProblemNote error={error} /> : null}
    </li>
  )
}

function AnalysisRow({ analysis, onChanged }: { analysis: SavedAnalysis; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(analysis.name)
  const [error, setError] = useState<unknown>(null)

  const rename = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    try {
      await projectsApi.renameAnalysis(analysis.id, name.trim())
      setRenaming(false)
      onChanged()
    } catch (failure) {
      setError(failure)
    }
  }

  const remove = async () => {
    try {
      await projectsApi.removeAnalysis(analysis.id)
      onChanged()
    } catch (failure) {
      setError(failure)
    }
  }

  let file = t('projects.analyses.noFile')
  if (analysis.dataset_filename)
    file = t('projects.analyses.of', { file: analysis.dataset_filename })
  else if (analysis.dataset_id === null && analysis.tool !== 'chart') {
    file = t('projects.analyses.fileDeleted')
  }

  return (
    <li className="space-y-2 py-3">
      {renaming ? (
        <form onSubmit={(event) => void rename(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={t('projects.analyses.rename')}
            value={name}
            maxLength={200}
            onChange={(event) => setName(event.target.value)}
            className={`${INPUT} min-w-0 flex-1`}
          />
          <button type="submit" disabled={name.trim() === ''} className={PRIMARY}>
            {t('projects.project.save')}
          </button>
          <button type="button" onClick={() => setRenaming(false)} className={BUTTON}>
            {t('projects.project.cancel')}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-medium">{analysis.name}</span>
          <Facts
            items={[
              t(`spectra.tabs.${analysis.tool}`),
              file,
              formatDateTime(analysis.updated_at, i18n.language),
            ]}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Link to={openAnalysisUrl(analysis.id)} className={SMALL}>
          {t('projects.analyses.open')}
        </Link>
        <button type="button" onClick={() => setRenaming(true)} className={SMALL}>
          {t('projects.analyses.rename')}
        </button>
        <ConfirmButton
          label={t('projects.actions.delete')}
          question={t('projects.analyses.deleteConfirm')}
          onConfirm={remove}
        />
      </div>
      {error ? <ProblemNote error={error} /> : null}
    </li>
  )
}

function ProjectContent({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const language = i18n.language
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [problem, setProblem] = useState<'missing' | 'failed' | null>(null)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const load = useCallback(() => {
    projectsApi
      .get(id)
      .then(setProject)
      .catch((failure: unknown) => {
        setProblem(failure instanceof ApiError && failure.status === 404 ? 'missing' : 'failed')
      })
  }, [id])

  useEffect(load, [load])

  const remove = async () => {
    try {
      await projectsApi.remove(id)
      navigate('/projects')
    } catch (failure) {
      setError(failure)
    }
  }

  if (problem) {
    return (
      <p role="alert" className="text-center text-sm text-rose-600">
        {t(problem === 'missing' ? 'projects.project.notFound' : 'projects.page.failed')}
      </p>
    )
  }
  if (!project) return <p className="text-center text-sm">{t('projects.project.loading')}</p>

  return (
    <div className="space-y-6">
      <section className={`${CARD} space-y-3`}>
        {editing ? (
          <EditProject
            project={project}
            onDone={() => {
              setEditing(false)
              load()
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="text-2xl font-bold break-words">{project.name}</h1>
              <button type="button" onClick={() => setEditing(true)} className={BUTTON}>
                {t('projects.project.edit')}
              </button>
            </div>
            {project.description ? (
              <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                {project.description}
              </p>
            ) : null}
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('projects.project.summary', {
                files: formatCount(project.dataset_count, language),
                analyses: formatCount(project.analysis_count, language),
                size: formatBytes(project.size_bytes, language, t),
              })}{' '}
              · {t('projects.project.updated', { date: formatDate(project.updated_at, language) })}
            </p>
          </>
        )}
      </section>

      <section className={`${CARD} space-y-4`}>
        <h2 className="text-lg font-semibold">{t('projects.files.title')}</h2>
        <AddFile projectId={project.id} onAdded={load} />
        {project.datasets.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('projects.files.empty')}</p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {project.datasets.map((dataset) => (
              <FileRow key={dataset.id} dataset={dataset} onChanged={load} />
            ))}
          </ul>
        )}
      </section>

      <section className={`${CARD} space-y-4`}>
        <h2 className="text-lg font-semibold">{t('projects.analyses.title')}</h2>
        {project.analyses.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t('projects.analyses.empty')}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {project.analyses.map((analysis) => (
              <AnalysisRow key={analysis.id} analysis={analysis} onChanged={load} />
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-2">
        <ConfirmButton
          label={t('projects.project.delete')}
          question={t('projects.project.deleteConfirm')}
          onConfirm={remove}
        />
        {error ? <ProblemNote error={error} /> : null}
      </div>
    </div>
  )
}

export function ProjectPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  return (
    <SignedIn next={`/projects/${id}`}>
      <main className="mx-auto max-w-4xl space-y-4 px-4 pt-6 pb-16">
        <Link
          to="/projects"
          className="text-sm text-indigo-700 hover:underline dark:text-indigo-300"
        >
          <span aria-hidden="true" className="inline-block rtl:rotate-180">
            ←
          </span>{' '}
          {t('projects.project.back')}
        </Link>
        <ProjectContent key={id} id={id} />
      </main>
    </SignedIn>
  )
}
