import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChangePassword } from './ChangePassword'

const { signIn, updateUser, signOut } = vi.hoisted(() => ({ signIn: vi.fn(), updateUser: vi.fn(), signOut: vi.fn() }))

vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithPassword: signIn, updateUser } } }))
vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { email: 'alice@test.dev' }, signOut }),
}))

beforeEach(() => {
  vi.clearAllMocks()
  signIn.mockResolvedValue({ error: null })
  updateUser.mockResolvedValue({ error: null })
  signOut.mockResolvedValue(undefined)
})

async function submit(current: string, next: string, repeat = next) {
  const user = userEvent.setup()
  render(<ChangePassword />)
  await user.click(screen.getByRole('button', { name: 'Change password' }))
  if (current) await user.type(screen.getByLabelText('Current password'), current)
  await user.type(screen.getByLabelText('New password'), next)
  await user.type(screen.getByLabelText('Repeat new password'), repeat)
  await user.click(screen.getAllByRole('button', { name: 'Change password' }).at(-1)!)
  return user
}

describe('ChangePassword', () => {
  it('checks the current password, changes it, then can stay logged in', async () => {
    const user = await submit('old-example', 'new-example')

    await user.click(await screen.findByRole('button', { name: 'Stay logged in here' }))

    expect(signIn).toHaveBeenCalledWith({ email: 'alice@test.dev', password: 'old-example' })
    expect(updateUser).toHaveBeenCalledWith({ password: 'new-example', current_password: 'old-example' })
    expect(signOut).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('logs out from all devices when asked to', async () => {
    const user = await submit('old-example', 'new-example')
    await user.click(await screen.findByRole('button', { name: 'Log out from all devices' }))
    expect(signOut).toHaveBeenCalledOnce()
  })

  it('never changes the password when the current one is wrong', async () => {
    signIn.mockResolvedValue({ error: Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials' }) })
    await submit('not-it', 'new-example')
    expect(await screen.findByText('That is not your current password')).toBeInTheDocument()
    expect(updateUser).not.toHaveBeenCalled()
  })

  it('shows why the server refused, and does not claim success', async () => {
    updateUser.mockResolvedValue({ error: new Error('Password is too weak') })
    await submit('old-example', 'new-example')
    expect(await screen.findByText('Password is too weak')).toBeInTheDocument()
    expect(screen.queryByText('Password changed')).not.toBeInTheDocument()
  })

  it.each([
    ['', 'new-example', 'new-example', 'Enter your current password'],
    ['old-example', 'short', 'short', 'Use at least 8 characters'],
    ['old-example', 'old-example', 'old-example', 'Choose a password you are not using now'],
    ['old-example', 'new-example', 'different', 'The two passwords do not match'],
  ])('rejects bad input before asking the server (%#)', async (current, next, repeat, error) => {
    await submit(current, next, repeat)
    expect(await screen.findByText(error)).toBeInTheDocument()
    expect(signIn).not.toHaveBeenCalled()
  })
})
