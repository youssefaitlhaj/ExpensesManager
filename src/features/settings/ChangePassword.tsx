import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { z } from 'zod'
import { Button } from '@/components/Button'
import { CheckIcon } from '@/components/icons'
import { Input } from '@/components/Input'
import { Sheet } from '@/components/Sheet'
import { useAuth } from '@/features/auth/AuthProvider'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { supabase } from '@/lib/supabase'
import { useTranslation, type TranslationKey } from '@/lib/i18n'

const schema = z
  .object({
    current: z.string().min(1, 'errors.enterCurrentPassword'),
    next: z.string().min(8, 'errors.passwordTooShort'),
    repeat: z.string(),
  })
  .refine((v) => v.next !== v.current, { path: ['next'], error: 'errors.samePassword' })
  .refine((v) => v.repeat === v.next, { path: ['repeat'], error: 'errors.passwordMismatch' })

type FormValues = z.infer<typeof schema>

/** The account card's password button, and the sheet it opens. */
export function ChangePassword() {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const online = useOnlineStatus()
  const [open, setOpen] = useState(false)
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)

  const show = () => {
    setChanged(false)
    setOpen(true)
  }
  // Not while a request is out: the password could change with nobody told.
  const close = () => {
    if (!busy) setOpen(false)
  }
  const logOut = async () => {
    setBusy(true)
    try {
      await signOut()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={show} disabled={!online || !user?.email}>
        {t('password.change')}
      </Button>
      <Sheet open={open} title={t(changed ? 'password.logOutTitle' : 'password.change')} onClose={close}>
        {changed ? (
          <div className="flex flex-col gap-4">
            <p role="status" className="flex items-center gap-2 text-sm font-medium text-good">
              <CheckIcon size={18} /> {t('password.changed')}
            </p>
            {/* Supabase ends every other session when a password changes, so
                this device is the only one left to ask about. */}
            <p className="text-sm text-muted">{t('password.logOutHint')}</p>
            <div className="flex flex-col gap-2">
              <Button onClick={logOut} disabled={busy}>{t('password.logOutAll')}</Button>
              <Button variant="secondary" onClick={close} disabled={busy}>{t('password.stay')}</Button>
            </div>
          </div>
        ) : (
          <PasswordForm email={user?.email ?? ''} onBusy={setBusy} onChanged={() => setChanged(true)} onCancel={close} />
        )}
      </Sheet>
    </>
  )
}

function PasswordForm({ email, onBusy, onChanged, onCancel }: {
  email: string
  onBusy: (busy: boolean) => void
  onChanged: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [serverError, setServerError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  const change = async ({ current, next }: FormValues) => {
    // The server only checks the current password when a project setting says
    // so, and otherwise ignores it. Signing in with it is always checked.
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: current })
    if (signInError?.code === 'invalid_credentials') {
      setError('current', { message: 'errors.wrongPassword' }, { shouldFocus: true })
      return
    }
    if (signInError) throw signInError

    const { error } = await supabase.auth.updateUser({ password: next, current_password: current })
    if (error) throw error
    onChanged()
  }

  const onSubmit = async (values: FormValues) => {
    setServerError(null)
    onBusy(true)
    try {
      await change(values)
    } catch (err) {
      // Supabase's own text (a weak password, too many tries) has no
      // translation; a dropped connection's says nothing useful.
      setServerError(err instanceof Error && !isAuthRetryableFetchError(err) ? err.message : t('errors.generic'))
    } finally {
      onBusy(false)
    }
  }

  const message = (key?: string) => (key ? t(key as TranslationKey) : undefined)

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      {/* Tells a password manager which saved login to update. */}
      <input type="text" autoComplete="username" value={email} readOnly hidden />
      <Input label={t('password.current')} type="password" autoComplete="current-password" error={message(errors.current?.message)} {...register('current')} />
      <Input label={t('password.new')} type="password" autoComplete="new-password" error={message(errors.next?.message)} {...register('next')} />
      <Input label={t('password.repeat')} type="password" autoComplete="new-password" error={message(errors.repeat?.message)} {...register('repeat')} />
      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{serverError}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={isSubmitting}>{t('password.change')}</Button>
      </div>
    </form>
  )
}
