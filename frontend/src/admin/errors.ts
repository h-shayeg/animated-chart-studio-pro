import { ApiError } from '../api'

// The text key that explains a failed admin request, in the page's language.
export function adminErrorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'auth.errors.network'
  if (error.status === 401) return 'auth.errors.signedOut'
  switch (error.code) {
    case 'own_account':
      return 'admin.errors.ownAccount'
    case 'no_such_plan':
      return 'admin.errors.noSuchPlan'
    case 'no_such_price':
      return 'admin.errors.noSuchPrice'
    case 'not_found':
      return 'admin.errors.notFound'
    default:
      break
  }
  if (error.status === 403) return 'admin.errors.notAdmin'
  if (error.status === 409) return 'admin.errors.conflict'
  if (error.status === 422) return 'admin.errors.badNumber'
  return 'auth.errors.unknown'
}
