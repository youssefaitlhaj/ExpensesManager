import { useState } from 'react'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { todayISO, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import type { SavingsEntry } from '@/lib/types'
import { useSavingsEntries, useDeleteSavingsEntry } from './useSavingsEntries'
import { useSavingsBalance } from './useSavingsBalance'
import { SavingsEntryForm } from './SavingsEntryForm'

export function SavingsPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: balance, isLoading: balanceLoading } = useSavingsBalance(month)
  const { data: entries, isLoading: entriesLoading } = useSavingsEntries()
  const remove = useDeleteSavingsEntry()

  const [editing, setEditing] = useState<SavingsEntry | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SavingsEntry | null>(null)

  if (balanceLoading || entriesLoading || !settings || !balance) {
    return <p className="text-muted">Loading…</p>
  }

  const { currency, locale } = settings

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Savings</h1>
        <Button onClick={() => setEditing('new')}>Add entry</Button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs uppercase tracking-wide text-muted">
          Balance as of {monthLabel(month, locale)}
        </p>
        <p data-testid="balance-total" className="text-3xl font-semibold tabular-nums">
          <Money cents={balance.total_cents} currency={currency} locale={locale} />
        </p>
        <div className="flex gap-6 border-t border-slate-100 pt-3 text-xs text-muted">
          <span>
            Accrued from monthly saving{' '}
            <span className="font-medium text-ink">
              <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
            </span>
          </span>
          <span>
            Added manually{' '}
            <span className="font-medium text-ink">
              <Money cents={balance.manual_cents} currency={currency} locale={locale} />
            </span>
          </span>
        </div>
        {balance.current_month_cents > 0 && (
          <p className="text-xs text-muted">
            Includes{' '}
            <Money
              cents={balance.current_month_cents}
              currency={currency}
              locale={locale}
              className="font-medium text-ink"
            />{' '}
            from {monthLabel(month, locale)}, which is still provisional and moves as you spend
            this month.
          </p>
        )}
      </div>

      <h2 className="text-sm font-semibold">Manual entries</h2>

      {entries?.length === 0 ? (
        <EmptyState
          title="No manual entries"
          description="Record money saved from other sources — a bonus, a gift — or a withdrawal."
          action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
        />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {entries?.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{entry.note ?? 'Manual entry'}</p>
                <p className="text-xs text-muted">
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
                    .format(new Date(`${entry.occurred_on}T00:00:00`))}
                </p>
              </div>
              <Money
                cents={entry.amount_cents}
                currency={currency}
                locale={locale}
                className={`text-sm font-medium tabular-nums ${
                  entry.amount_cents < 0 ? 'text-bad' : 'text-good'
                }`}
              />
              <button
                type="button"
                aria-label={`Edit ${entry.note ?? 'entry'}`}
                onClick={() => setEditing(entry)}
                className="text-xs text-accent"
              >
                Edit
              </button>
              <button
                type="button"
                aria-label={`Delete ${entry.note ?? 'entry'}`}
                onClick={() => setPendingDelete(entry)}
                className="text-xs text-muted hover:text-bad"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New savings entry' : 'Edit savings entry'}
        onClose={() => setEditing(null)}
      >
        <SavingsEntryForm
          entry={editing && editing !== 'new' ? editing : undefined}
          defaultDate={todayISO()}
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this savings entry?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.note ?? 'Manual entry'} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={currency} locale={locale} />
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
