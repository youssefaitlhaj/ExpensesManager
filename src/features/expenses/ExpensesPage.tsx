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
import { todayISO, isSameMonth, monthLabel } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import type { ExpenseWithCategory } from '@/lib/types'
import { useExpenses, useDeleteExpense } from './useExpenses'
import { ExpenseForm } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'
import { ExpenseDonut } from './ExpenseDonut'

export function ExpensesPage() {
  const { t, language } = useTranslation()
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: expenses, isLoading, error } = useExpenses(month)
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
  const monthName = monthLabel(month, localeForLanguage(language)).split(' ')[0]

  const filtering = filter !== '' || search.trim() !== ''

  if (isLoading || !settings) return <PageSkeleton rows={3} />
  if (error) return <p role="alert" className="text-bad">{t('expenses.loadError')}</p>

  // Adding to a past or future month should default to that month's 1st, not today.
  const defaultDate = isSameMonth(month, new Date()) ? todayISO() : month

  return (
    <section className="flex flex-col gap-4">
      {/* No add button here: the tab bar's ＋ (sidebar on desktop) adds from anywhere. */}
      <PageHeader title={t('expenses.title')} />

      <div className="flex items-end justify-between gap-3 px-0.5">
        <div>
          <p className="text-[12.5px] font-medium text-muted">
            {t(filtering ? 'expenses.matchingIn' : 'expenses.spentIn', { month: monthName })}
          </p>
          <p data-testid="expenses-total" className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em] tabular-nums">
            <Money cents={sumCents(visible.map((e) => e.amount_cents))} currency={settings.currency} locale={settings.locale} />
          </p>
        </div>
        <p className="pb-1.5 text-[12.5px] font-medium text-muted">{t('expenses.count', { count: visible.length })}</p>
      </div>

      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Input
            type="search"
            label={t('expenses.searchLabels')}
            hideLabel
            placeholder={t('expenses.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-[44%] max-w-56 shrink-0">
          <Select
            label={t('expenses.filterByCategory')}
            hideLabel
            value={filter}
            onChange={setFilter}
            className="w-full"
            options={[
              { value: '', label: t('expenses.allCategories') },
              ...(categories ?? []).map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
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
          <ExpenseList
            expenses={visible}
            currency={settings.currency}
            locale={settings.locale}
            onEdit={setEditing}
            onDelete={(id) => remove.mutate(id)}
          />
          {/* What the month's expenses were, by label. The month-by-month
              bars moved to Forecast. */}
          <ExpenseDonut expenses={visible} currency={settings.currency} locale={settings.locale} categoryId={filter} />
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
