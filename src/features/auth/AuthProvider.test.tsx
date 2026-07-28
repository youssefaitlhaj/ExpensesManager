import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './AuthProvider'
import type { Session } from '@supabase/supabase-js'

type AuthChangeCallback = (event: string, session: Session | null) => void

let authStateCallback: AuthChangeCallback = () => {}

const getSession = vi.fn()
const onAuthStateChange = vi.fn((cb: AuthChangeCallback) => {
  authStateCallback = cb
  return { data: { subscription: { unsubscribe: vi.fn() } } }
})
const signOut = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: (...args: unknown[]) => getSession(...args),
      onAuthStateChange: (cb: AuthChangeCallback) => onAuthStateChange(cb),
      signOut: (...args: unknown[]) => signOut(...args),
    },
  },
}))

function sessionFor(userId: string): Session {
  return { user: { id: userId } } as Session
}

function renderAuthProvider(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <div />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  authStateCallback = () => {}
  getSession.mockResolvedValue({ data: { session: null } })
})

describe('AuthProvider query cache clearing', () => {
  it('clears the cache on SIGNED_OUT', () => {
    const client = new QueryClient()
    client.setQueryData(['categories'], [{ id: 'cat-1' }])
    renderAuthProvider(client)

    authStateCallback('SIGNED_OUT', null)

    expect(client.getQueryData(['categories'])).toBeUndefined()
  })

  it('clears the cache when a different user signs in', () => {
    const client = new QueryClient()
    renderAuthProvider(client)

    authStateCallback('SIGNED_IN', sessionFor('user-a'))
    client.setQueryData(['categories'], [{ id: 'cat-1' }])

    authStateCallback('SIGNED_IN', sessionFor('user-b'))

    expect(client.getQueryData(['categories'])).toBeUndefined()
  })

  it('does not clear the cache on TOKEN_REFRESHED for the same user', () => {
    const client = new QueryClient()
    renderAuthProvider(client)

    authStateCallback('SIGNED_IN', sessionFor('user-a'))
    client.setQueryData(['categories'], [{ id: 'cat-1' }])

    authStateCallback('TOKEN_REFRESHED', sessionFor('user-a'))

    expect(client.getQueryData(['categories'])).toEqual([{ id: 'cat-1' }])
  })

  it('does not clear the cache on INITIAL_SESSION for the same user', () => {
    const client = new QueryClient()
    renderAuthProvider(client)

    authStateCallback('SIGNED_IN', sessionFor('user-a'))
    client.setQueryData(['categories'], [{ id: 'cat-1' }])

    authStateCallback('INITIAL_SESSION', sessionFor('user-a'))

    expect(client.getQueryData(['categories'])).toEqual([{ id: 'cat-1' }])
  })
})
