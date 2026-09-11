import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { persister } from '@/lib/queryClient'

type AuthValue = {
  session: Session | null
  user: User | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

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
    supabase.auth.getSession().then(({ data }) => {
      userIdRef.current = data.session?.user.id ?? null
      setSession(data.session)
      setLoading(false)

      // Anything written offline and still queued from a previous run goes
      // out now. It waits for the session on purpose: sent any earlier it
      // would be rejected as unauthenticated, and a rejected write is gone.
      if (data.session) void queryClient.resumePausedMutations()
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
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
      setSession(next)
    })

    return () => sub.subscription.unsubscribe()
  }, [queryClient])

  const value: AuthValue = {
    session,
    user: session?.user ?? null,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
