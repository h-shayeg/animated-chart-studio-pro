// Each tool has its own colour. The classes are written out whole so Tailwind keeps them.
export type Accent =
  | 'indigo'
  | 'teal'
  | 'rose'
  | 'violet'
  | 'emerald'
  | 'sky'
  | 'cyan'
  | 'orange'
  | 'fuchsia'
  | 'blue'
  | 'amber'
  | 'purple'

export const ACCENTS: Record<Accent, { primary: string; choice: string }> = {
  indigo: {
    primary:
      'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-indigo-500 aria-pressed:bg-indigo-500 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  blue: {
    primary:
      'rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  teal: {
    primary:
      'rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-teal-600 aria-pressed:bg-teal-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  emerald: {
    primary:
      'rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-emerald-600 aria-pressed:bg-emerald-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  violet: {
    primary:
      'rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-violet-600 aria-pressed:bg-violet-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  sky: {
    primary:
      'rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-sky-600 aria-pressed:bg-sky-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  cyan: {
    primary:
      'rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-cyan-700 aria-pressed:bg-cyan-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  orange: {
    primary:
      'rounded-lg bg-orange-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-orange-700 aria-pressed:bg-orange-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  fuchsia: {
    primary:
      'rounded-lg bg-fuchsia-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-fuchsia-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-fuchsia-700 aria-pressed:bg-fuchsia-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  purple: {
    primary:
      'rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-purple-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-purple-700 aria-pressed:bg-purple-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  amber: {
    primary:
      'rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-amber-600 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-amber-700 aria-pressed:bg-amber-700 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
  rose: {
    primary:
      'rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60',
    choice:
      'rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium transition aria-pressed:border-rose-600 aria-pressed:bg-rose-600 aria-pressed:text-white disabled:opacity-60 dark:border-slate-700',
  },
}

export const INPUT_CLASS =
  'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900'
