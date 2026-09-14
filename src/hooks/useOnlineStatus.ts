import { useEffect, useState } from 'react'
import { isNetworkOnline, subscribeNetwork } from '@/lib/syncGate'

/**
 * Whether the device has a network. Deliberately not React Query's online
 * flag: that one also goes false while the write queue is held for a conflict,
 * which is a different thing to tell the user about.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(isNetworkOnline)

  useEffect(() => subscribeNetwork(setOnline), [])

  return online
}
