import { ApiError } from '../api'

// The text key that explains a failed request about saved work, in the page's language.
export function projectErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'auth.errors.network'
  if (error.status === 401) return 'auth.errors.signedOut'
  switch (error.code) {
    case 'project_limit':
      return 'projects.errors.projectLimit'
    case 'storage_full':
      return 'projects.errors.storageFull'
    case 'tool_not_in_plan':
      return 'projects.errors.toolNotInPlan'
    case 'too_large':
      return 'projects.errors.tooLarge'
    case 'not_found':
      return 'projects.errors.notFound'
    case 'file_damaged':
      return 'projects.errors.fileDamaged'
    default:
      break
  }
  // A file the tools cannot read, or one over the upload limit, is refused before it is saved.
  if (error.status === 413) return 'projects.errors.fileTooLarge'
  if (error.status === 422) return 'projects.errors.unreadable'
  return 'auth.errors.unknown'
}

// Whether a better plan would let the request through, so the message links to the plans.
export function needsBiggerPlan(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ['project_limit', 'storage_full', 'tool_not_in_plan'].includes(error.code ?? '')
  )
}
