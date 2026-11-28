import { useEffect, useState } from 'react'
import { Button } from './Button'
import { useMountTransition } from '@/hooks/useMountTransition'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { Conflict } from '@/lib/syncConflicts'

const EXIT_MS = 200

type Props = {
  conflicts: Conflict[]
  onKeepServer: () => void
  onKeepLocal: () => void
  onDecideLater: () => void
}

const SECTION_LABEL: Record<Conflict['section'], TranslationKey> = {
  expenses: 'nav.expenses',
  budgets: 'nav.budgets',
  salary: 'settings.income',
  recurring: 'nav.recurring',
  savings: 'nav.savings',
}

function groupBySection(conflicts: Conflict[]) {
  const groups = new Map<Conflict['section'], Conflict[]>()
  for (const conflict of conflicts) {
    const bucket = groups.get(conflict.section) ?? []
    bucket.push(conflict)
    groups.set(conflict.section, bucket)
  }
  return [...groups.entries()]
}

/**
 * Asked when a write made offline turns out to contradict what the server now
 * holds. Same overlay and card as every other dialog in the app -- this is the
 * least ordinary moment the app has, so it is the worst possible one to look
 * like it came from somewhere else.
 *
 * The difference is folded away behind "Show changed data" on purpose: the
 * question is which version to keep, and most people will answer it without
 * needing to read a diff. The ones who do need it get both sides, server on
 * the left, this device on the right.
 */
export function SyncConflictDialog({ conflicts, onKeepServer, onKeepLocal, onDecideLater }: Props) {
  const { t } = useTranslation()
  const [showData, setShowData] = useState(false)
  const { mounted, entering } = useMountTransition(conflicts.length > 0, EXIT_MS)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape is the least destructive answer, not a cancel: nothing is
      // decided and nothing is thrown away.
      if (e.key === 'Escape') onDecideLater()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onDecideLater])

  if (!mounted) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className={`absolute inset-0 bg-black/40 ${entering ? 'animate-fade-in' : 'animate-fade-out'}`}
        aria-hidden="true"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={t('sync.conflictTitle')}
        className={`relative flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-surface p-5
                    shadow-overlay sm:rounded-2xl ${
                      entering
                        ? 'animate-slide-up sm:animate-scale-in'
                        : 'animate-slide-down sm:animate-scale-out'
                    }`}
      >
        <h2 className="text-base font-semibold tracking-tight">{t('sync.conflictTitle')}</h2>
        <p className="mt-2 text-sm text-muted">
          {t('sync.conflictBody', { count: conflicts.length })}
        </p>

        <button
          type="button"
          onClick={() => setShowData((open) => !open)}
          aria-expanded={showData}
          className="mt-3 self-start rounded-md text-sm font-medium text-accent-ink underline
                     underline-offset-2 hover:text-accent-ink/80 focus:outline-none
                     focus:ring-2 focus:ring-accent-ink/30"
        >
          {showData ? t('sync.hideChangedData') : t('sync.showChangedData')}
        </button>

        {showData && (
          <div className="mt-3 flex-1 overflow-y-auto rounded-lg border border-line p-3">
            <div className="flex justify-end gap-6 border-b border-line pb-1.5 text-xs font-medium uppercase tracking-wide text-muted">
              <span>{t('sync.serverSide')}</span>
              <span>{t('sync.localSide')}</span>
            </div>

            {groupBySection(conflicts).map(([section, rows]) => (
              <section key={section} className="mt-3 first:mt-2">
                <h3 className="text-sm font-semibold">{t(SECTION_LABEL[section])}</h3>
                <ul className="mt-1 flex flex-col gap-1">
                  {rows.map((row) => (
                    <li key={row.mutationId} className="text-sm">
                      {row.fields.map((field) => (
                        <p key={field.field} className="flex gap-2">
                          <span className="text-muted">•</span>
                          <span className="min-w-0 flex-1 truncate">{row.caption}:</span>
                          <span className="tabular-nums">
                            {field.server ?? t('sync.missing')} — {field.local ?? t('sync.missing')}
                          </span>
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onDecideLater}>
            {t('sync.decideLater')}
          </Button>
          <Button type="button" variant="secondary" onClick={onKeepServer}>
            {t('sync.keepServer')}
          </Button>
          <Button type="button" onClick={onKeepLocal}>
            {t('sync.keepLocal')}
          </Button>
        </div>
      </div>
    </div>
  )
}
