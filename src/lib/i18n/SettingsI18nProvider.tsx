import type { ReactNode } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSettings } from '@/features/settings/useSettings'
import { I18nProvider } from './index'

/**
 * Bridges the household's `locale` setting into `I18nProvider`. Skips the
 * settings query entirely while signed out -- it would otherwise fire a
 * doomed, RLS-blocked request on the Login page -- and `I18nProvider` falls
 * back to the stored/browser language on its own in that case.
 */
export function SettingsI18nProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { data: settings } = useSettings({ enabled: !!user })

  return <I18nProvider locale={settings?.locale}>{children}</I18nProvider>
}
