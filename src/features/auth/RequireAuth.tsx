import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useTranslation } from '@/lib/i18n'
import { useAuth } from './AuthProvider'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted" role="status">
        {t('common.loadingEllipsis')}
      </div>
    )
  }

  if (!session) return <Navigate to="/login" replace />

  return <>{children}</>
}
