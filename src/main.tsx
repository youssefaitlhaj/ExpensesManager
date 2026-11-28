import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { queryClient, persistOptions } from '@/lib/queryClient'
// Writes restored from storage are resumed by AuthProvider, once there is a
// session to send them with -- not here. Sending them the instant the cache
// is back would race Supabase restoring the session, and a 401 would destroy
// work the user did offline.
import { registerMutationDefaults } from '@/lib/registerMutations'
import { installSyncGate } from '@/lib/syncGate'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { SettingsI18nProvider } from '@/lib/i18n/SettingsI18nProvider'
import { ThemeProvider } from '@/lib/theme'
import App from './App'
import './index.css'

// Before the restore, never after: a mutation that comes back from storage
// carries its variables but not its function, and finds one by key.
registerMutationDefaults(queryClient)

// Takes over React Query's online detection, so a queued write cannot be sent
// before the app has had the chance to ask about a clash.
installSyncGate()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
    >
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <SettingsI18nProvider>
              <App />
            </SettingsI18nProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </PersistQueryClientProvider>
  </StrictMode>,
)
