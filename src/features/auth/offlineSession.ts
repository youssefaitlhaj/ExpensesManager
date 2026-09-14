import type { Session, User } from '@supabase/supabase-js'

const KEY = 'expenger-last-user'

type LastUser = { id: string; email: string | undefined }

/**
 * Who was signed in last time, kept so the app can open without a network.
 *
 * Only an id and an email: Supabase already stores the real tokens, and a
 * second copy of a refresh token is a second thing to leak. This is enough to
 * answer the only question a cold start offline has to answer -- whether to
 * show the app or the login page.
 */
// Storage is missing in some environments (a jsdom run, Safari with site data
// blocked) and throws in others when full. Losing the offline hint is a worse
// experience, never a crash.
function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function rememberUser(user: User | null) {
  try {
    if (!user) {
      storage()?.removeItem(KEY)
      return
    }
    const stored: LastUser = { id: user.id, email: user.email }
    storage()?.setItem(KEY, JSON.stringify(stored))
  } catch {
    /* out of quota, or blocked: the app still works, it just cannot
       remember who to open as when offline */
  }
}

export function readLastUser(): LastUser | null {
  try {
    const raw = storage()?.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as LastUser
    return parsed?.id ? parsed : null
  } catch {
    return null
  }
}

/**
 * A stand-in for the real session while there is no network to validate one
 * with. It carries no usable token on purpose -- nothing is sent with it.
 * Reads come from the persisted cache and writes wait in the queue, and by the
 * time either touches the network Supabase has refreshed the real session.
 */
export function offlineSession(user: LastUser): Session {
  return {
    access_token: '',
    refresh_token: '',
    expires_in: 0,
    token_type: 'bearer',
    user: { id: user.id, email: user.email } as User,
  } as Session
}
