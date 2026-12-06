import { create } from 'zustand'

import { accessApi, type Access } from './api'

// What is free until the server has answered. Only a first guess for the page: the server
// checks every paid request itself.
export const FREE_GUESS: readonly string[] = ['chart', 'xrd']

// unknown: not asked yet; ready: the server answered; error: it could not be asked.
export type AccessStatus = 'unknown' | 'ready' | 'error'

interface AccessState {
  access: Access | null
  status: AccessStatus
  load: () => Promise<void>
}

export const useAccessStore = create<AccessState>()((set) => ({
  access: null,
  status: 'unknown',
  load: async () => {
    try {
      set({ access: await accessApi.access(), status: 'ready' })
    } catch {
      set({ access: null, status: 'error' })
    }
  },
}))

// The features the page should treat as open now.
export function openFeatures(state: Pick<AccessState, 'access'>): readonly string[] {
  return state.access?.features ?? FREE_GUESS
}
