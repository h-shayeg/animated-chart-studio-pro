import { create } from 'zustand'

import { authApi, type SignUpData, type User } from './api'

// unknown: not asked yet; anonymous: nobody is signed in; signed-in: `user` is set.
export type AuthStatus = 'unknown' | 'anonymous' | 'signed-in'

interface AuthState {
  user: User | null
  status: AuthStatus
  load: () => Promise<void>
  signIn: (email: string, password: string) => Promise<User>
  signUp: (data: SignUpData) => Promise<User>
  signOut: () => Promise<void>
  setUser: (user: User | null) => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  status: 'unknown',
  load: async () => {
    try {
      const user = await authApi.me()
      set({ user, status: 'signed-in' })
    } catch {
      // 401 means nobody is signed in. Any other failure, such as a server that cannot be
      // reached, is treated the same way: everything that needs no account still works.
      set({ user: null, status: 'anonymous' })
    }
  },
  signIn: async (email, password) => {
    const user = await authApi.login(email, password)
    set({ user, status: 'signed-in' })
    return user
  },
  signUp: async (data) => {
    const user = await authApi.register(data)
    set({ user, status: 'signed-in' })
    return user
  },
  signOut: async () => {
    try {
      await authApi.logout()
    } finally {
      set({ user: null, status: 'anonymous' })
    }
  },
  setUser: (user) => set({ user, status: user ? 'signed-in' : 'anonymous' }),
}))
