import { useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Select } from '@/components/Select'
import { Money } from '@/components/Money'
import { sumCents } from '@/lib/money'
import { todayISO, isSameMonth } from '@/lib/dates'
import { useTranslation } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import type { ExpenseWithCategory } from '@/lib/types'
import { useExpenses, useDeleteExpense } from './useExpenses'
import { ExpenseForm } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'

export function ExpensesPage() {
  const { t } = useTranslation()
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

  if (isLoading || !settings) return <PageSkeleton rows={3} />
  if (error) return <p role="alert" className="text-bad">{t('expenses.loadError')}</p>

  // Adding to a past or future month should default to that month's 1st, not today.
  const defaultDate = isSameMonth(month, new Date()) ? todayISO() : month

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('expenses.title')}
        subtitle={
          <>
            {t('expenses.total')}{' '}
            <Money
              cents={sumCents(visible.map((e) => e.amount_cents))}
              currency={settings.currency}
              locale={settings.locale}
              className="font-medium text-ink"
            />
          </>
        }
        action={<Button onClick={() => setEditing('new')}>{t('expenses.addExpense')}</Button>}
      />

      <Select
        label={t('expenses.filterByCategory')}
        hideLabel
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        <option value="">{t('expenses.allCategories')}</option>
        {categories?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

      {visible.length === 0 ? (
        <EmptyState
          title={t('expenses.noExpensesMonth')}
          description={t('expenses.noExpensesMonthDescription')}
          action={<Button onClick={() => setEditing('new')}>{t('expenses.addExpense')}</Button>}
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
        title={editing === 'new' ? t('expenses.newExpense') : t('expenses.editExpense')}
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
