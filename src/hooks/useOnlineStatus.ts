import { useEffect, useState } from 'react'
import { onlineManager } from '@tanstack/react-query'

/**
 * Reads React Query's online manager rather than `navigator.onLine` directly.
 * That manager is what decides whether a write goes out or waits in the queue,
 * so anything the UI says about being offline has to come from the same place
 * -- otherwise the banner and the queue can disagree, and one of them is
 * lying to the user.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => onlineManager.isOnline())

  useEffect(() => onlineManager.subscribe(setOnline), [])

  return online
}
