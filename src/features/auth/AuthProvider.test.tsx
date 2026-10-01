import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { AuthProvider, useAuth } from './AuthProvider'
import { readLastUser, rememberUser } from './offlineSession'
import { AuthRetryableFetchError, type Session, type User } from '@supabase/supabase-js'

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

describe('AuthProvider with no network', () => {
  function Probe() {
    const { session, loading } = useAuth()
    if (loading) return <p>loading</p>
    return <p>{session ? `signed in as ${session.user.email}` : 'signed out'}</p>
  }

  function renderProbe() {
    return render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Probe />
        </AuthProvider>
      </QueryClientProvider>,
    )
  }

  beforeEach(() => {
    rememberUser({ id: 'user-1', email: 'alice@test.dev' } as User)
    onlineManager.setOnline(false)
  })

  afterEach(() => {
    vi.useRealTimers()
    onlineManager.setOnline(true)
    rememberUser(null)
  })

  it('opens as the last signed-in user when the token cannot be refreshed', async () => {
    // What Supabase returns offline once the stored access token has expired.
    getSession.mockResolvedValue({ data: { session: null } })
    renderProbe()

    expect(await screen.findByText('signed in as alice@test.dev')).toBeInTheDocument()
  })

  it('does not sit on the spinner when getSession never answers', async () => {
    vi.useFakeTimers()
    getSession.mockReturnValue(new Promise(() => {}))
    renderProbe()

    expect(screen.getByText('loading')).toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.getByText('signed in as alice@test.dev')).toBeInTheDocument()
  })

  it('stops loading on the first auth event, whatever getSession does', async () => {
    // Supabase emits INITIAL_SESSION as soon as the app subscribes, often
    // well before getSession answers -- and once it did not end the loading
    // state, the app showed a spinner and nothing else, for good.
    rememberUser(null)
    getSession.mockReturnValue(new Promise(() => {}))
    renderProbe()

    await act(async () => {
      authStateCallback('INITIAL_SESSION', null)
    })

    expect(screen.getByText('signed out')).toBeInTheDocument()
  })

  it('stays signed in when Supabase reports no session before getSession answers', async () => {
    // Offline with an expired access token, Supabase emits INITIAL_SESSION
    // with null -- it could not refresh, but it has not signed anyone out.
    // Treating that as a sign-out erased the remembered user and showed the
    // login page to someone who could not reach the server to use it.
    let answer: (value: unknown) => void = () => {}
    getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    renderProbe()

    await act(async () => {
      authStateCallback('INITIAL_SESSION', null)
    })
    await act(async () => {
      answer({ data: { session: null } })
    })

    expect(screen.getByText('signed in as alice@test.dev')).toBeInTheDocument()
    expect(readLastUser()?.id).toBe('user-1')
  })

  it('opens offline even when the browser claims to be online', async () => {
    // Safari reports navigator.onLine true on a network that reaches nothing,
    // so the failed refresh itself is the reliable sign there is no network.
    onlineManager.setOnline(true)
    getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    })
    renderProbe()

    expect(await screen.findByText('signed in as alice@test.dev')).toBeInTheDocument()
  })

  it('shows the login page when nobody has signed in on this device', async () => {
    rememberUser(null)
    getSession.mockResolvedValue({ data: { session: null } })
    renderProbe()

    expect(await screen.findByText('signed out')).toBeInTheDocument()
  })

  it('still trusts the server when there is a network', async () => {
    onlineManager.setOnline(true)
    getSession.mockResolvedValue({ data: { session: null } })
    renderProbe()

    expect(await screen.findByText('signed out')).toBeInTheDocument()
  })
})
