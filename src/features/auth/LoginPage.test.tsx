import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { LoginPage } from './LoginPage'

const signInWithPassword = vi.fn()
const signUp = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
      signUp: (...args: unknown[]) => signUp(...args),
    },
  },
}))

let mockSession: { user: { id: string } } | null = null

vi.mock('./AuthProvider', () => ({
  useAuth: () => ({ session: mockSession, loading: false }),
}))

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>Dashboard stub</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockSession = null
  signInWithPassword.mockResolvedValue({ error: null })
  signUp.mockResolvedValue({ error: null })
})

describe('LoginPage', () => {
  it('signs in with the entered credentials', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'hunter2hunter2')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'alice@test.dev',
      password: 'hunter2hunter2',
    })
  })

  it('shows the error returned by Supabase', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials')
  })

  it('switches to sign-up mode and creates an account', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: /create one/i }))
    await user.type(screen.getByLabelText('Email'), 'bob@test.dev')
    await user.type(screen.getByLabelText('Password'), 'hunter2hunter2')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(signUp).toHaveBeenCalledWith({
      email: 'bob@test.dev',
      password: 'hunter2hunter2',
      options: { emailRedirectTo: window.location.origin },
    })
    expect(signInWithPassword).not.toHaveBeenCalled()
  })

  it('rejects a password shorter than eight characters', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(signInWithPassword).not.toHaveBeenCalled()
  })

  it('redirects to the dashboard once a session exists', async () => {
    mockSession = { user: { id: 'u1' } }
    renderLogin()

    expect(await screen.findByText('Dashboard stub')).toBeInTheDocument()
  })

  it('redirects after a successful sign-in updates the session', async () => {
    const user = userEvent.setup()
    renderLogin()

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'hunter2hunter2')

    // Simulate AuthProvider's context updating after onAuthStateChange fires,
    // the way it really would once Supabase confirms the sign-in.
    mockSession = { user: { id: 'u1' } }
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Dashboard stub')).toBeInTheDocument()
  })

  it('stays on the login form while there is no session', () => {
    renderLogin()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })
})
