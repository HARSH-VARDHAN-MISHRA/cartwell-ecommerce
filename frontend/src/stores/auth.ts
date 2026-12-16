import { create } from 'zustand'
import type { Session, User } from '../lib/types'

// The access token lives only in memory, never in localStorage, so a script injected into
// the page cannot find it there. The refresh token is an HttpOnly cookie we cannot read at all.
type AuthState = {
  user: User | null
  access: string | null
  ready: boolean
  signIn: (session: Session) => void
  signOut: () => void
  setUser: (user: User) => void
}

// Not a secret. It only saves visitors a pointless "am I signed in?" request.
const HINT = 'cartwell-was-signed-in'
export const wasSignedIn = () => localStorage.getItem(HINT) === '1'

export const useAuth = create<AuthState>((set) => ({
  user: null,
  access: null,
  ready: false,
  signIn: ({ user, access }) => {
    localStorage.setItem(HINT, '1')
    set({ user, access, ready: true })
  },
  signOut: () => {
    localStorage.removeItem(HINT)
    set({ user: null, access: null, ready: true })
  },
  setUser: (user) => set({ user }),
}))
