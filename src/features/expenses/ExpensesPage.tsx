import { useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Select } from '@/components/Select'
import { Input } from '@/components/Input'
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
import { ExpenseDonut } from './ExpenseDonut'
import { ChartCarousel } from '@/components/ChartCarousel'
import { MonthlyBarChart } from '@/components/MonthlyBarChart'
import { monthlyTotals, useExpenseHistory } from './useExpenseHistory'

export function ExpensesPage() {
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: expenses, isLoading, error } = useExpenses(month)
  const { data: history } = useExpenseHistory(month)
  const remove = useDeleteExpense()

  const [editing, setEditing] = useState<ExpenseWithCategory | 'new' | null>(null)
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')

  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (e: { category_id: string; label: string | null }) =>
      (!filter || e.category_id === filter) &&
      // Label only: it is the caption the list shows and the donut slices
      // by, so a search narrows the chart to slices you can see.
      (!needle || (e.label ?? '').toLowerCase().includes(needle))
  }, [filter, search])

  const visible = useMemo(() => (expenses ?? []).filter(matches), [expenses, matches])
  // The same filter over every month, so the bars compare like with like.
  const totals = useMemo(
    () => monthlyTotals((history ?? []).filter(matches), month),
    [history, matches, month],
  )

  const filtering = filter !== '' || search.trim() !== ''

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

      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="sm:flex-1">
          <Input
            type="search"
            label={t('expenses.searchLabels')}
            hideLabel
            placeholder={t('expenses.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="sm:w-56">
          <Select
            label={t('expenses.filterByCategory')}
            hideLabel
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full"
          >
            <option value="">{t('expenses.allCategories')}</option>
            {categories?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={filtering ? t('expenses.noMatches') : t('expenses.noExpensesMonth')}
          description={
            filtering ? t('expenses.noMatchesDescription') : t('expenses.noExpensesMonthDescription')
          }
          action={
            filtering ? undefined : (
              <Button onClick={() => setEditing('new')}>{t('expenses.addExpense')}</Button>
            )
          }
        />
      ) : (
        <>
          <ChartCarousel label={t('expenses.charts')}>
            <ExpenseDonut
              expenses={visible}
              currency={settings.currency}
              locale={settings.locale}
              categoryId={filter}
            />
            <MonthlyBarChart
              title={t('expenses.monthlyComparison')}
              totals={totals}
              month={month}
              currency={settings.currency}
              locale={settings.locale}
              stagger={1}
            />
          </ChartCarousel>
          <ExpenseList
            expenses={visible}
            currency={settings.currency}
            locale={settings.locale}
            onEdit={setEditing}
            onDelete={(id) => remove.mutate(id)}
          />
        </>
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
