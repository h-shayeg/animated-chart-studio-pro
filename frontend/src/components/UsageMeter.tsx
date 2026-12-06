import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { formatCount } from '../access/format'
import type { Usage } from '../projects/api'
import { formatBytes, fullness } from '../projects/format'

function Bar({ label, share }: { label: string; share: number }) {
  const percent = Math.round(share * 100)
  const colour = share >= 1 ? 'bg-rose-500' : share >= 0.8 ? 'bg-amber-500' : 'bg-indigo-500'
  return (
    <div className="space-y-1">
      <p className="text-sm">{label}</p>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div className={`h-full ${colour}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

// How much of the plan's room the saved work takes: projects and storage.
export function UsageMeter({ usage }: { usage: Usage }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const used = formatCount(usage.projects, language)
  const stored = formatBytes(usage.storage_bytes, language, t)
  const projectsLabel =
    usage.max_projects === null
      ? t('projects.usage.projectsUnlimited', { used })
      : t('projects.usage.projects', { used, max: formatCount(usage.max_projects, language) })
  const storageLabel =
    usage.max_storage_bytes === null
      ? t('projects.usage.storageUnlimited', { used: stored })
      : t('projects.usage.storage', {
          used: stored,
          max: formatBytes(usage.max_storage_bytes, language, t),
        })
  const projectShare = fullness(usage.projects, usage.max_projects)
  const storageShare = fullness(usage.storage_bytes, usage.max_storage_bytes)

  return (
    <div className="space-y-3">
      <Bar label={projectsLabel} share={projectShare} />
      <Bar label={storageLabel} share={storageShare} />
      {projectShare >= 1 || storageShare >= 1 ? (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          {t('projects.usage.full')}{' '}
          <Link to="/pricing" className="font-medium underline">
            {t('projects.usage.seePlans')}
          </Link>
        </p>
      ) : null}
    </div>
  )
}
