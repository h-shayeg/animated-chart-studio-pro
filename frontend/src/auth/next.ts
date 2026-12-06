// Where to go after signing in. Only a path on this site is followed, so a link such as
// /signin?next=https://evil.example cannot send someone to another site.
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/'
  return next
}
