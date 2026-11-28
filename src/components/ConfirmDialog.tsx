import { useEffect, type ReactNode } from 'react'
import { Button } from './Button'
import { useMountTransition } from '@/hooks/useMountTransition'
import { useTranslation } from '@/lib/i18n'

type Props = {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

const EXIT_MS = 200

/**
 * Styled like Sheet (same overlay/card treatment) rather than the browser's
 * native confirm(), so a destructive action asks in the app's own voice.
 * role="alertdialog" (not Sheet's "dialog") is the correct ARIA role for a
 * dialog whose purpose is a yes/no interruption rather than general content.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  const { t } = useTranslation()
  const { mounted, entering } = useMountTransition(open, EXIT_MS)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className={`absolute inset-0 bg-black/40 ${entering ? 'animate-fade-in' : 'animate-fade-out'}`}
        onClick={onCancel}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        // Rises from the bottom edge on mobile, scales in place on desktop.
        className={`relative w-full max-w-sm rounded-t-2xl bg-surface p-5 shadow-overlay sm:rounded-2xl ${
          entering
            ? 'animate-slide-up sm:animate-scale-in'
            : 'animate-slide-down sm:animate-scale-out'
        }`}
      >
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        <p className="mt-2 text-sm text-muted">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="button" variant="danger" onClick={onConfirm}>
            {confirmLabel ?? t('common.delete')}
          </Button>
        </div>
      </div>
    </div>
  )
}
