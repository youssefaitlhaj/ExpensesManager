import { createClient } from '@supabase/supabase-js'
import { isDemo } from '@/demo/mode'
import { DEMO_AUTH_KEY, demoFetch } from '@/demo/backend'
import { startDemo } from '@/demo/seed'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!isDemo && (!url || !anonKey)) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.')
}

// The demo never reaches a server: every request is answered in the browser,
// and its session lives under its own key so a real one is left untouched.
if (isDemo) startDemo()

export const supabase = isDemo
  ? createClient('https://demo.invalid', 'demo', {
      auth: { persistSession: true, autoRefreshToken: false, storageKey: DEMO_AUTH_KEY },
      global: { fetch: demoFetch },
    })
  : createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
