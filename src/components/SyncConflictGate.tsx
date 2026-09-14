import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutationState, useQueryClient } from '@tanstack/react-query'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useSettings } from '@/features/settings/useSettings'
import { detectConflicts, keepLocal, keepServer, type Conflict } from '@/lib/syncConflicts'
import { holdQueue, releaseQueue } from '@/lib/syncGate'
import { SyncConflictDialog } from './SyncConflictDialog'

/**
 * Stands between the write queue and the network.
 *
 * The moment anything is queued the gate closes, because React Query drains
 * the queue the instant it believes it is online and that is exactly when the
 * question needs asking. Once there is a connection the queued writes are
 * compared against the server, and the gate opens by itself unless something
 * actually contradicts -- the common case, where the user is never told
 * anything because there is nothing to tell them.
 */
export function SyncConflictGate() {
  const client = useQueryClient()
  const online = useOnlineStatus()
  const { data: settings } = useSettings()

  const paused = useMutationState({
    filters: { status: 'pending' },
    select: (mutation) => mutation.state.isPaused,
  })
  const queued = paused.filter(Boolean).length

  const [conflicts, setConflicts] = useState<Conflict[]>([])
  // Set by "Decide later": the queue stays shut and the question is not asked
  // again until something changes.
  const [deferred, setDeferred] = useState(false)
  const checking = useRef(false)

  useEffect(() => {
    if (queued === 0) {
      releaseQueue()
      setDeferred(false)
      return
    }
    if (!deferred) holdQueue()
  }, [queued, deferred])

  useEffect(() => {
    if (!online || queued === 0 || deferred || conflicts.length > 0 || checking.current) return

    checking.current = true
    detectConflicts(client, {
      currency: settings?.currency ?? 'USD',
      locale: settings?.locale ?? 'en-US',
    })
      .then((found) => {
        if (found.length === 0) releaseQueue()
        else setConflicts(found)
      })
      .finally(() => {
        checking.current = false
      })
  }, [online, queued, deferred, conflicts.length, client, settings?.currency, settings?.locale])

  const onKeepLocal = useCallback(() => {
    keepLocal()
    setConflicts([])
  }, [])

  const onKeepServer = useCallback(() => {
    keepServer(client, conflicts)
    setConflicts([])
  }, [client, conflicts])

  const onDecideLater = useCallback(() => {
    setDeferred(true)
    setConflicts([])
  }, [])

  return (
    <SyncConflictDialog
      conflicts={conflicts}
      onKeepLocal={onKeepLocal}
      onKeepServer={onKeepServer}
      onDecideLater={onDecideLater}
    />
  )
}
