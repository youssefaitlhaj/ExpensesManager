import { onlineManager } from '@tanstack/react-query'

/**
 * Owns the answer to "may the queue drain?", which stopped being the same
 * question as "is there a network?" the moment a queued write could contradict
 * what the server now holds. React Query resumes paused writes the instant it
 * believes it is online, so the only way to get a word in first -- to ask the
 * user which version wins -- is to be the one telling it.
 */
let held = false
let networkOnline = typeof navigator === 'undefined' ? true : navigator.onLine
const listeners = new Set<(online: boolean) => void>()

function publish() {
  onlineManager.setOnline(networkOnline && !held)
  for (const listener of listeners) listener(networkOnline)
}

/** Call once at startup, before anything can queue. */
export function installSyncGate() {
  onlineManager.setEventListener(() => {
    const update = () => {
      networkOnline = navigator.onLine
      publish()
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    update()
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  })
}

/** Stop the queue draining while a conflict is unanswered. */
export function holdQueue() {
  if (held) return
  held = true
  publish()
}

export function releaseQueue() {
  if (!held) return
  held = false
  publish()
}

export function isQueueHeld() {
  return held
}

/** Whether the device has a network, regardless of what the queue is doing. */
export function isNetworkOnline() {
  return networkOnline
}

export function subscribeNetwork(listener: (online: boolean) => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Test seam: drives the gate without dispatching browser events. */
export function setNetworkOnlineForTest(online: boolean) {
  networkOnline = online
  publish()
}
