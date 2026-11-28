import { useRegisterSW } from 'virtual:pwa-register/react'
import { useTranslation } from '@/lib/i18n'
import { Button } from './Button'

export function UpdatePrompt() {
  const { t } = useTranslation()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div className="fixed inset-x-4 bottom-20 z-50 flex items-center gap-3 rounded-xl bg-ink px-4 py-3 text-surface shadow-lg sm:left-auto sm:right-4 sm:w-80">
      <p className="flex-1 text-sm">{t('app.updateAvailable')}</p>
      <Button onClick={() => updateServiceWorker(true)}>{t('app.updateReload')}</Button>
      <button
        type="button"
        aria-label={t('app.dismissUpdate')}
        onClick={() => setNeedRefresh(false)}
        className="text-surface/70"
      >
        ✕
      </button>
    </div>
  )
}
