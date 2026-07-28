import { useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { sumCents } from '@/lib/money'
import { todayISO, isSameMonth } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import type { ExpenseWithCategory } from '@/lib/types'
import { useExpenses, useDeleteExpense } from './useExpenses'
import { ExpenseForm } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'

export function ExpensesPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: expenses, isLoading, error } = useExpenses(month)
  const remove = useDeleteExpense()

  const [editing, setEditing] = useState<ExpenseWithCategory | 'new' | null>(null)
  const [filter, setFilter] = useState('')

  const visible = useMemo(
    () => (filter ? (expenses ?? []).filter((e) => e.category_id === filter) : expenses ?? []),
    [expenses, filter],
  )

  if (isLoading || !settings) return <p className="text-muted">Loading…</p>
  if (error) return <p role="alert" className="text-bad">Could not load expenses.</p>

  // Adding to a past or future month should default to that month's 1st, not today.
  const defaultDate = isSameMonth(month, new Date()) ? todayISO() : month

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Expenses</h1>
          <p className="text-sm text-muted">
            Total{' '}
            <Money
              cents={sumCents(visible.map((e) => e.amount_cents))}
              currency={settings.currency}
              locale={settings.locale}
              className="font-medium text-ink"
            />
          </p>
        </div>
        <Button onClick={() => setEditing('new')}>Add expense</Button>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="sr-only">Filter by category</span>
        <select
          aria-label="Filter by category"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>

      {visible.length === 0 ? (
        <EmptyState
          title="No expenses this month"
          description="Add your first expense to see it broken down on the dashboard."
          action={<Button onClick={() => setEditing('new')}>Add expense</Button>}
        />
      ) : (
        <ExpenseList
          expenses={visible}
          currency={settings.currency}
          locale={settings.locale}
          onEdit={setEditing}
          onDelete={(id) => remove.mutate(id)}
        />
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New expense' : 'Edit expense'}
        onClose={() => setEditing(null)}
      >
        <ExpenseForm
          expense={editing && editing !== 'new' ? editing : undefined}
          defaultDate={defaultDate}
          onDone={() => setEditing(null)}
        />
      </Sheet>
    </section>
  )
}
