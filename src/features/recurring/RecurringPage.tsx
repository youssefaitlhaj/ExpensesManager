import { useState } from 'react'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card } from '@/components/Card'
import { Money } from '@/components/Money'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import { currentMonthKey, monthLabel, todayISO } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import type { RecurringRule } from '@/lib/types'
import { useRecurringRules, useDeleteRule } from './useRecurringRules'
import { RecurringForm } from './RecurringForm'
import { scheduleSummary } from './schedule'

export function RecurringPage() {
  const { t, language } = useTranslation()
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">{t('recurring.loadError')}</p>

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? t('recurring.unknown')

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('recurring.pageTitle')}
        action={<Button onClick={() => setEditing('new')}>{t('recurring.addRule')}</Button>}
      />

      {rules?.length === 0 ? (
        <EmptyState
          title={t('recurring.noRules')}
          description={t('recurring.noRulesDescription')}
          action={<Button onClick={() => setEditing('new')}>{t('recurring.addRule')}</Button>}
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-slate-200">
            {rules?.map((rule) => (
              <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {rule.label}
                    {!rule.is_active && <span className="ml-2 text-xs text-muted">{t('recurring.paused')}</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {nameOf(rule.category_id)} · {rule.bank && <>{rule.bank} · </>}
                    {scheduleSummary(rule, t, localeForLanguage(language), todayISO())}
                    {rule.end_month && (
                      <span className={rule.end_month < currentMonthKey() ? 'text-bad' : ''}>
                        {' '}
                        · {rule.end_month < currentMonthKey() ? t('recurring.ended') : t('recurring.ends')}{' '}
                        {monthLabel(rule.end_month, settings.locale)}
                      </span>
                    )}
                  </p>
                </div>
                <Money
                  cents={rule.amount_cents}
                  currency={settings.currency}
                  locale={settings.locale}
                  className="text-sm font-medium tabular-nums"
                />
                <RowAction onClick={() => setEditing(rule)}>{t('common.edit')}</RowAction>
                <RowAction tone="destructive" onClick={() => setPendingDelete(rule)}>
                  {t('common.delete')}
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted">{t('recurring.deleteHint')}</p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? t('recurring.newRule') : t('recurring.editRule')}
        onClose={() => setEditing(null)}
      >
        <RecurringForm rule={editing && editing !== 'new' ? editing : undefined} onDone={() => setEditing(null)} />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('recurring.deleteConfirmTitle')}
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={settings.currency} locale={settings.locale} />.{' '}
              {t('recurring.deleteConfirmDescription')}
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
