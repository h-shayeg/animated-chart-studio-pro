import { ApiError } from '../api'

// What the request was, since the same status means different things on different forms.
export type AuthAction = 'signIn' | 'signUp' | 'link' | 'changePassword' | 'other'

// The text key that explains a failed request. The server's own message is English only, so
// the page shows its own text in the chosen language instead.
export function authErrorKey(error: unknown, action: AuthAction): string {
  if (!(error instanceof ApiError)) return 'auth.errors.network'
  const { status } = error
  if (status === 429) return 'auth.errors.tooMany'
  if (status === 403) return 'auth.errors.otherSite'
  if (status === 422) return 'auth.errors.check'
  if (action === 'signIn' && status === 401) return 'auth.errors.credentials'
  if (action === 'signUp' && status === 409) return 'auth.errors.emailTaken'
  if (action === 'link' && status === 400) return 'auth.errors.invalidLink'
  if (action === 'changePassword' && status === 400) return 'auth.errors.wrongPassword'
  if (status === 401) return 'auth.errors.signedOut'
  return 'auth.errors.unknown'
}
