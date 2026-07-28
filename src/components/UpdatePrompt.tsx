import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './Button'

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div className="fixed inset-x-4 bottom-20 z-50 flex items-center gap-3 rounded-xl bg-ink px-4 py-3 text-white shadow-lg sm:left-auto sm:right-4 sm:w-80">
      <p className="flex-1 text-sm">A new version is available.</p>
      <Button onClick={() => updateServiceWorker(true)}>Reload</Button>
      <button
        type="button"
        aria-label="Dismiss update"
        onClick={() => setNeedRefresh(false)}
        className="text-white/60"
      >
        ✕
      </button>
    </div>
  )
}
