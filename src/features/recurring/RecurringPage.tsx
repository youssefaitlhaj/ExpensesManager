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
import { currentMonthKey, monthLabel } from '@/lib/dates'
import type { RecurringRule } from '@/lib/types'
import { useRecurringRules, useDeleteRule } from './useRecurringRules'
import { RecurringForm } from './RecurringForm'

export function RecurringPage() {
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load recurring expenses.</p>

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? 'Unknown'

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Recurring expenses"
        action={<Button onClick={() => setEditing('new')}>Add rule</Button>}
      />

      {rules?.length === 0 ? (
        <EmptyState
          title="No recurring expenses"
          description="Add rent, subscriptions, or loan payments once and they appear automatically each month."
          action={<Button onClick={() => setEditing('new')}>Add rule</Button>}
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-slate-200">
            {rules?.map((rule) => (
              <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {rule.label}
                    {!rule.is_active && <span className="ml-2 text-xs text-muted">(paused)</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {nameOf(rule.category_id)} · day {rule.day_of_month}
                    {rule.end_month && (
                      <span className={rule.end_month < currentMonthKey() ? 'text-bad' : ''}>
                        {' '}
                        · {rule.end_month < currentMonthKey() ? 'ended' : 'ends'} {monthLabel(rule.end_month)}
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
                <RowAction onClick={() => setEditing(rule)}>Edit</RowAction>
                <RowAction tone="destructive" onClick={() => setPendingDelete(rule)}>
                  Delete
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted">
        Deleting a rule stops future months. Expenses it already generated stay put — edit or delete
        those from the Expenses page.
      </p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New recurring expense' : 'Edit recurring expense'}
        onClose={() => setEditing(null)}
      >
        <RecurringForm rule={editing && editing !== 'new' ? editing : undefined} onDone={() => setEditing(null)} />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this recurring rule?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={settings.currency} locale={settings.locale} />.
              Expenses it already generated are not affected.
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
