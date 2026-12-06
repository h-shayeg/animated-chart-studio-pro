import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'

import { useAuthStore } from '../auth/store'
import { projectsApi, type Json, type Project, type ToolCode } from '../projects/api'
import type { SavedRef } from '../projects/saved'
import { ProblemNote } from './ProjectParts'

export interface Work {
  settings: Json
  result: Json | null
}

interface SaveWorkProps {
  tool: ToolCode
  // The file the work was done on, to save with it; null when it is already saved (`saved`).
  file: File | null
  header: boolean
  defaultName: string
  // Where this work is saved already; null when it has not been saved.
  saved: SavedRef | null
  // Nothing to save yet: no file has been opened.
  disabled?: boolean
  collect: () => Work
  onSaved: (saved: SavedRef) => void
}

const NEW_PROJECT = 'new'
const BUTTON =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium transition hover:border-indigo-400 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900'
const PRIMARY =
  'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60'
const INPUT =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900'

interface SaveDialogProps extends Omit<SaveWorkProps, 'disabled'> {
  onClose: () => void
}

// Choosing the project and the name, the first time a piece of work is saved.
function SaveDialog({
  tool,
  file,
  header,
  defaultName,
  saved,
  collect,
  onSaved,
  onClose,
}: SaveDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [projectId, setProjectId] = useState<string>(saved?.projectId ?? NEW_PROJECT)
  const [projectName, setProjectName] = useState('')
  const [name, setName] = useState(defaultName)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)

  useEffect(() => {
    let current = true
    projectsApi
      .list()
      .then((found) => {
        if (!current) return
        setProjects(found)
        setProjectId((chosen) =>
          chosen === NEW_PROJECT && found[0] && !saved ? found[0].id : chosen,
        )
      })
      .catch((error: unknown) => {
        if (current) setFailure(error)
      })
    return () => {
      current = false
    }
  }, [saved])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setFailure(null)
    try {
      const project =
        projectId === NEW_PROJECT
          ? await projectsApi.create(projectName.trim())
          : (projects ?? []).find((item) => item.id === projectId)
      if (!project) throw new Error('No project')
      // The file goes with the work, unless it is already saved in this project.
      let datasetId = saved?.projectId === project.id ? saved.datasetId : null
      if (datasetId === null && file) {
        datasetId = (await projectsApi.upload(project.id, file, header)).id
      }
      const work = collect()
      const analysis = await projectsApi.saveAnalysis(project.id, {
        tool,
        name: name.trim(),
        dataset_id: datasetId,
        settings: work.settings,
        result: work.result,
      })
      onSaved({
        projectId: project.id,
        projectName: project.name,
        datasetId,
        analysisId: analysis.id,
        analysisName: analysis.name,
      })
      onClose()
    } catch (error) {
      setFailure(error)
    } finally {
      setBusy(false)
    }
  }

  const needsProjectName = projectId === NEW_PROJECT
  const ready = name.trim() !== '' && (!needsProjectName || projectName.trim() !== '')

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(event) => void submit(event)}
        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-start shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {t('projects.save.title')}
        </h2>
        {projects === null && !failure ? (
          <p className="text-sm">{t('projects.save.loading')}</p>
        ) : (
          <>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t('projects.save.project')}</span>
              <select
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                className={INPUT}
              >
                {(projects ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
                <option value={NEW_PROJECT}>{t('projects.save.newProject')}</option>
              </select>
            </label>
            {needsProjectName ? (
              <label className="block space-y-1 text-sm">
                <span className="font-medium">{t('projects.save.newProjectName')}</span>
                <input
                  value={projectName}
                  maxLength={200}
                  onChange={(event) => setProjectName(event.target.value)}
                  className={INPUT}
                />
              </label>
            ) : null}
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t('projects.save.name')}</span>
              <input
                value={name}
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
                className={INPUT}
              />
            </label>
          </>
        )}
        {failure ? <ProblemNote error={failure} /> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={BUTTON}>
            {t('projects.save.cancel')}
          </button>
          <button type="submit" disabled={busy || !ready || projects === null} className={PRIMARY}>
            {busy ? t('projects.save.saving') : t('projects.save.confirm')}
          </button>
        </div>
      </form>
    </div>
  )
}

// Saving needs an account; this comes back to the same page after signing in.
function SignInToSave() {
  const { t } = useTranslation()
  const location = useLocation()
  const next = encodeURIComponent(`${location.pathname}${location.search}`)
  return (
    <Link to={`/signin?next=${next}`} className={BUTTON}>
      {t('projects.save.signIn')}
    </Link>
  )
}

// The save button of a tool. The first save asks where; later saves write over the same analysis.
export function SaveWork(props: SaveWorkProps) {
  const { t } = useTranslation()
  const status = useAuthStore((state) => state.status)
  const { saved, disabled = false, collect, onSaved } = props
  const [dialog, setDialog] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<unknown>(null)
  const close = useCallback(() => setDialog(false), [])

  if (status === 'unknown') return null
  if (status === 'anonymous') return <SignInToSave />

  const saveOver = async (analysisId: string) => {
    setBusy(true)
    setFailure(null)
    try {
      const work = collect()
      const analysis = await projectsApi.saveOver(analysisId, work.settings, work.result)
      onSaved({ ...(saved as SavedRef), analysisName: analysis.name })
    } catch (error) {
      setFailure(error)
    } finally {
      setBusy(false)
    }
  }

  const analysisId = saved?.analysisId ?? null
  return (
    <div className="flex max-w-44 flex-col items-start gap-1">
      <button
        type="button"
        disabled={disabled || busy}
        title={disabled ? t('projects.save.nothing') : undefined}
        onClick={() => {
          if (analysisId) void saveOver(analysisId)
          else setDialog(true)
        }}
        className={BUTTON}
      >
        {busy ? t('projects.save.saving') : t('projects.save.button')}
      </button>
      {saved && analysisId ? (
        <>
          <Link
            to={`/projects/${saved.projectId}`}
            className="max-w-full truncate text-xs text-slate-600 underline dark:text-slate-400"
          >
            {t('projects.save.saved', { project: saved.projectName })}
          </Link>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => setDialog(true)}
            className="text-xs font-medium text-indigo-700 underline disabled:opacity-60 dark:text-indigo-300"
          >
            {t('projects.save.copy')}
          </button>
        </>
      ) : null}
      {failure ? <ProblemNote error={failure} /> : null}
      {dialog ? <SaveDialog {...props} onClose={close} /> : null}
    </div>
  )
}
