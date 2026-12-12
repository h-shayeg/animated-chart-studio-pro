import type { TFunction } from 'i18next'

// The name of an audit action on the page; an action the page does not know keeps its own name.
export function actionLabel(action: string, t: TFunction): string {
  const key = `admin.audit.actions.${action.replace('.', '_')}`
  const text = t(key)
  return text === key ? action : text
}

// The details of an audit event as short "name: value" pairs, the source of the change aside.
export function detailsText(details: Record<string, unknown> | null): string {
  if (!details) return ''
  return Object.entries(details)
    .filter(([key, value]) => key !== 'source' && value !== null && value !== undefined)
    .map(
      ([key, value]) =>
        `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`,
    )
    .join(' · ')
}
