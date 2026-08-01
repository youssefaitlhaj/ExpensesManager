import { useEffect, type ReactNode } from 'react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useMountTransition } from '@/hooks/useMountTransition'

type Props = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

const EXIT_MS = 200

export function Sheet({ open, title, onClose, children }: Props) {
  const online = useOnlineStatus()
  const { mounted, entering } = useMountTransition(open, EXIT_MS)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!mounted) return null

  return (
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
        // scales in place on desktop where it's a centred dialog.
        className={`relative w-full max-w-md rounded-t-2xl bg-white p-5 shadow-overlay sm:rounded-2xl ${
          entering
            ? 'animate-slide-up sm:animate-scale-in'
            : 'animate-slide-down sm:animate-scale-out'
        }`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg px-2 py-1 text-muted transition hover:bg-slate-100 hover:text-ink"
          >
            ✕
          </button>
        </div>
        {!online && (
          <p role="status" className="mb-3 rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn-text">
            You are offline. Saving will fail until the connection returns.
          </p>
        )}
        {children}
      </div>
    </div>
  )
}
