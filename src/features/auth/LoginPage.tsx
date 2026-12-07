import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Logo } from '@/components/Logo'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useAuth } from './AuthProvider'

const schema = z.object({
  email: z.email('errors.invalidEmail'),
  password: z.string().min(8, 'errors.passwordTooShort'),
})

type FormValues = z.infer<typeof schema>

export function LoginPage() {
  const { t, language, setLanguage } = useTranslation()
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
      // Supabase's own error text -- arbitrary server copy with no
      // translation key, same known limitation as mapDbError's fallback.
      setServerError(error.message)
      return
    }

    if (mode === 'signup') {
      setNotice('login.accountCreatedNotice')
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <div className="flex justify-end gap-1 text-xs">
        <button
          type="button"
          aria-pressed={language === 'en'}
          onClick={() => setLanguage('en')}
          className={`rounded-md px-2 py-1 transition ${language === 'en' ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:text-ink'}`}
        >
          {t('app.languageEnglish')}
        </button>
        <button
          type="button"
          aria-pressed={language === 'fr'}
          onClick={() => setLanguage('fr')}
          className={`rounded-md px-2 py-1 transition ${language === 'fr' ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:text-ink'}`}
        >
          {t('app.languageFrench')}
        </button>
      </div>

      <header className="flex flex-col items-center text-center">
        <Logo title="Expenger" className="h-28 w-28 animate-rise-in" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Expenger</h1>
        <p className="mt-1 text-sm text-muted">
          {mode === 'signin' ? t('login.signInSubtitle') : t('login.signUpSubtitle')}
        </p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Input
          label={t('login.email')}
          type="email"
          autoComplete="email"
          error={errors.email?.message ? t(errors.email.message as TranslationKey) : undefined}
          {...register('email')}
        />
        <Input
          label={t('login.password')}
          type="password"
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          error={errors.password?.message ? t(errors.password.message as TranslationKey) : undefined}
          {...register('password')}
        />

        {serverError && (
          <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
            {serverError}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-good">
            {t(notice as TranslationKey)}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting}>
          {mode === 'signin' ? t('login.signIn') : t('login.signUp')}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        {mode === 'signin' ? t('login.noAccount') : t('login.hasAccount')}{' '}
        <button
          type="button"
          className="font-medium text-accent-ink underline"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin')
            setServerError(null)
            setNotice(null)
          }}
        >
          {mode === 'signin' ? t('login.createOne') : t('login.signIn')}
        </button>
      </p>
    </main>
  )
}
