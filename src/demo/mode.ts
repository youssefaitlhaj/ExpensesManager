/**
 * Demo mode: the whole app runs against a made-up household kept in this
 * browser's localStorage, with no account and no server.
 *
 * Opening /demo turns it on. That has to happen here, at import time, because
 * the Supabase client reads `isDemo` when it is built -- before any component
 * renders.
 */
const FLAG = 'expenger-demo'

if (typeof window !== 'undefined' && window.location.pathname === '/demo') {
  window.localStorage.setItem(FLAG, '1')
  window.history.replaceState(null, '', '/')
}

export const isDemo = typeof window !== 'undefined' && window.localStorage.getItem(FLAG) === '1'

/** Back to the real app. The demo household stays stored, so /demo resumes it. */
export function leaveDemo() {
  window.localStorage.removeItem(FLAG)
  window.location.assign('/login')
}
