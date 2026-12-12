import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { isAuthRetryableFetchError, type Session, type User } from '@supabase/supabase-js'
import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { persister } from '@/lib/queryClient'
import { isDemo, leaveDemo } from '@/demo/mode'
import { offlineSession, readLastUser, rememberUser } from './offlineSession'

type AuthValue = {
  session: Session | null
  user: User | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

/** Long enough that a slow-but-working network still wins, short enough that
 *  a dead one is not a wait. */
const OFFLINE_FALLBACK_MS = 3000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()
  // Tracks the signed-in user id across onAuthStateChange calls so we can
  // tell "same user, token refreshed" apart from "a different user signed
  // in" without depending on React state (which is async relative to the
  // callback firing).
  const userIdRef = useRef<string | null>(null)

  useEffect(() => {
    let settled = false

    const start = (next: Session | null) => {
      if (settled) return
      settled = true
      userIdRef.current = next?.user.id ?? null
      setSession(next)
      setLoading(false)
    }

    // With no network, getSession() either returns nothing (the stored token
    // has expired and cannot be refreshed) or does not return at all -- and
    // the app sat on a spinner forever, or bounced to a login page it could
    // not submit. Neither is right for a device that already knows who is
    // using it and is holding a week of their data.
    const fallback = () => {
      const last = readLastUser()
      // Nobody has signed in on this device, so there is nothing to show but
      // the login page -- even though it cannot be submitted offline.
      start(last ? offlineSession(last) : null)
    }

    const timer = window.setTimeout(fallback, OFFLINE_FALLBACK_MS)

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (data.session) {
          rememberUser(data.session.user)
          start(data.session)
        } else if (isAuthRetryableFetchError(error) || !onlineManager.isOnline()) {
          // A refresh that failed for want of a network. Safari can report
          // itself online on a connection that reaches nothing, so the error
          // is the better witness of the two.
          fallback()
        } else {
          start(null)
        }
      })
      .catch(fallback)
      .finally(() => window.clearTimeout(timer))

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // Offline with an expired access token, Supabase cannot refresh it and
      // emits INITIAL_SESSION with null -- while keeping the session stored,
      // because nobody signed out. Taken at its word, that forgot the last
      // user and showed a login page that cannot be submitted offline. When
      // someone has signed in on this device, leave the call to getSession
      // (or the fallback timer), which can tell offline from signed out.
      if (event === 'INITIAL_SESSION' && !next && readLastUser()) return

      const previousUserId = userIdRef.current
      const nextUserId = next?.user.id ?? null

      // Every cached query is scoped to the signed-in household, so a
      // change of identity must drop all of it — not just the household
      // id — otherwise the next user can briefly see the previous user's
      // rendered data before anything refetches. TOKEN_REFRESHED and
      // INITIAL_SESSION for the SAME user must NOT clear: that would throw
      // away good data and force pointless refetches on every token
      // refresh.
      if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && nextUserId !== previousUserId)) {
        queryClient.clear()
        // The cache also lives in storage now, where clear() alone would
        // leave it for the next person to sign in on this device -- along
        // with any write they never made.
        void persister.removeClient()
      }

      userIdRef.current = nextUserId
      // Only a real sign-out forgets the user; other events without a session
      // can be a network failure, not a decision to leave.
      if (next) rememberUser(next.user)
      else if (event === 'SIGNED_OUT') rememberUser(null)
      setSession(next)
      // Supabase fires INITIAL_SESSION as soon as this subscribes, which is
      // usually the first thing to arrive. It has to end the loading state as
      // well as claim the boot, or the offline fallback is blocked from
      // running and the app sits on the spinner for good.
      settled = true
      setLoading(false)
    })

    return () => {
      window.clearTimeout(timer)
      sub.subscription.unsubscribe()
    }
  }, [queryClient])

  const value: AuthValue = {
    session,
    user: session?.user ?? null,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
      if (isDemo) leaveDemo()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
