import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { useAuth } from './AuthProvider'

const schema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters'),
})

type FormValues = z.infer<typeof schema>

export function LoginPage() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  // RequireAuth only guards the protected routes; nothing otherwise sends an
  // already-authenticated user away from /login, including right after a
  // successful sign-in updates the session here.
  if (session) return <Navigate to="/" replace />

  const onSubmit = async ({ email, password }: FormValues) => {
    setServerError(null)
    setNotice(null)

    const { error } =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : // Without emailRedirectTo, Supabase falls back to the project's
          // dashboard "Site URL" for the confirmation link — which stays
          // whatever it was last set to (often a local dev address) even
          // once the app is deployed. Using the ORIGIN THE SIGNUP ACTUALLY
          // HAPPENED FROM means the link always points at whichever
          // deployment sent the email. This still requires that origin to
          // be added to the project's Auth → URL Configuration →
          // Redirect URLs allow-list, or Supabase rejects it.
          await supabase.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin },
          })

    if (error) {
      setServerError(error.message)
      return
    }

    if (mode === 'signup') {
      setNotice('Account created. Check your email if confirmation is required.')
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <header className="flex flex-col items-center text-center">
        <img
          src="/icon-192.png"
          alt="Expenger"
          className="h-20 w-20 rounded-2xl shadow-lift"
        />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Expenger</h1>
        <p className="mt-1 text-sm text-muted">
          {mode === 'signin' ? 'Sign in to your account.' : 'Create an account to get started.'}
        </p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input
          label="Password"
          type="password"
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          error={errors.password?.message}
          {...register('password')}
        />

        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
            {serverError}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-good">
            {notice}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
        <button
          type="button"
          className="font-medium text-accent underline"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin')
            setServerError(null)
            setNotice(null)
          }}
        >
          {mode === 'signin' ? 'Create one' : 'Sign in'}
        </button>
      </p>
    </main>
  )
}
