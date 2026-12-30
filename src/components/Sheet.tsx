import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useTranslation } from '@/lib/i18n'
import { useMountTransition } from '@/hooks/useMountTransition'

type Props = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** Opened from inside another Sheet. Escape then closes this one only, and
   *  the offline banner is left to the parent rather than shown twice. */
  nested?: boolean
}

const EXIT_MS = 200

export function Sheet({ open, title, onClose, children, nested }: Props) {
  const { t } = useTranslation()
  const online = useOnlineStatus()
  const { mounted, entering } = useMountTransition(open, EXIT_MS)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // A nested sheet listens in the capture phase and stops the event before
      // it can reach the parent's own window listener, so one Escape dismisses
      // one sheet -- not the dialog and the form behind it together.
      if (nested) e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, nested)
    return () => window.removeEventListener('keydown', onKey, nested)
  }, [open, onClose, nested])

  if (!mounted) return null

  // In <body>, because a transformed ancestor (an animated Card) would
  // otherwise become what `fixed` is measured against, not the screen.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className={`absolute inset-0 bg-black/40 ${entering ? 'animate-fade-in' : 'animate-fade-out'}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // Rises from the bottom edge on mobile where it's a true sheet, and
        // scales in place on desktop where it's a centred dialog. Capped at
        // the viewport's height: the header stays put and the body scrolls,
        // so a long form never runs off a phone screen with Save out of reach.
        className={`relative flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl bg-surface shadow-overlay sm:rounded-2xl ${
          entering
            ? 'animate-slide-up sm:animate-scale-in'
            : 'animate-slide-down sm:animate-scale-out'
        }`}
      >
        {/* The grab handle says "this is a sheet" on a phone; desktop shows a dialog. */}
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line sm:hidden" />
        <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-3 sm:pt-5">
          <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="rounded-lg px-2 py-1 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            ✕
          </button>
        </div>
        {/* Padded inside the scroll area, not outside it, so focus rings on
            the edge fields aren't clipped. */}
        <div className="overflow-y-auto overscroll-contain px-5 pb-5 pt-1">
          {!online && !nested && (
            <p role="status" className="mb-3 rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn-text">
              {t('app.offlineSaveQueued')}
            </p>
          )}
          {children}
        </div>
      </div>
    </div>,
    document.body,
  )
}
