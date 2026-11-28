import { useMutationState } from '@tanstack/react-query'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { isQueueHeld } from '@/lib/syncGate'
import { useTranslation } from '@/lib/i18n'
import { Spinner } from './Spinner'

/**
 * The one place that says what the app has and has not managed to save.
 *
 * Offline, a write is not lost and it is not done either -- it sits in a queue
 * on the device. That state has to be visible, or the only honest thing left
 * to tell the user is the old banner's "changes are disabled", which stopped
 * being true when the queue arrived.
 */
export function SyncStatus() {
  const { t } = useTranslation()
  const online = useOnlineStatus()

  // A paused mutation is one waiting for a connection; a pending one that is
  // not paused is in flight right now.
  const paused = useMutationState({
    filters: { status: 'pending' },
    select: (mutation) => mutation.state.isPaused,
  })
  const queued = paused.filter(Boolean).length
  const syncing = paused.length - queued

  // A write the database refused. Left unsaid, it looks exactly like a write
  // that succeeded -- the optimistic row simply disappears at the next
  // refetch, with nothing to explain why.
  const failed = useMutationState({ filters: { status: 'error' } }).length

  if (!online) {
    return (
      <p role="status" className="bg-warn/15 px-4 py-2 text-center text-sm text-warn-text">
        {t('app.offline')}
        {queued > 0 && <> {t('app.offlineQueued', { count: queued })}</>}
      </p>
    )
  }

  if (failed > 0) {
    return (
      <p role="status" className="bg-bad/10 px-4 py-2 text-center text-sm text-bad">
        {t('app.syncFailed', { count: failed })}
      </p>
    )
  }

  // Online, with writes still waiting: the queue is being held for an answer
  // the user postponed. Saying "offline" here would be a lie, and saying
  // nothing would leave the changes looking saved.
  if (queued > 0 && isQueueHeld()) {
    return (
      <p role="status" className="bg-warn/15 px-4 py-2 text-center text-sm text-warn-text">
        {t('sync.held')}
      </p>
    )
  }

  if (syncing === 0) return null

  return (
    <p
      role="status"
      className="flex items-center justify-center gap-2 bg-accent-ink/10 px-4 py-2 text-center text-sm text-accent-ink"
    >
      <Spinner size="sm" label={t('app.syncing', { count: syncing })} />
      {t('app.syncing', { count: syncing })}
    </p>
  )
}
