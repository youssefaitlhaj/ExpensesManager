import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money } from '@/components/Money'
import { RowAction } from '@/components/RowAction'
import { sumCents } from '@/lib/money'
import { useTranslation } from '@/lib/i18n'
import type { ExpenseWithCategory } from '@/lib/types'
import { isPendingExpense } from './useExpenses'

type Props = {
  expenses: ExpenseWithCategory[]
  currency: string
  locale: string
  onEdit: (expense: ExpenseWithCategory) => void
  onDelete: (id: string) => void
}

function groupByDay(expenses: ExpenseWithCategory[]) {
  const groups = new Map<string, ExpenseWithCategory[]>()
  for (const expense of expenses) {
    const bucket = groups.get(expense.occurred_on) ?? []
    bucket.push(expense)
    groups.set(expense.occurred_on, bucket)
  }
  return [...groups.entries()]
}

export function ExpenseList({ expenses, currency, locale, onEdit, onDelete }: Props) {
  const { t } = useTranslation()
  const [pendingDelete, setPendingDelete] = useState<ExpenseWithCategory | null>(null)

  return (
    <>
      <div className="flex flex-col gap-4">
        {groupByDay(expenses).map(([day, items]) => (
          <section
            key={day}
            role="group"
            aria-label={day}
            className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card"
          >
            <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
                {new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' })
                  .format(new Date(`${day}T00:00:00`))}
              </h3>
              <span data-testid="day-subtotal" className="text-xs font-medium text-muted">
                <Money cents={sumCents(items.map((i) => i.amount_cents))} currency={currency} locale={locale} />
              </span>
            </header>

            <ul className="divide-y divide-slate-100">
              {items.map((expense) => (
                <li key={expense.id} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: expense.category?.color ?? '#6b7280' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {expense.category?.name ?? t('expenses.uncategorized')}
                      {expense.recurring_rule_id && (
                        <span title={t('expenses.generatedFromRecurring')} className="ml-1.5 text-xs text-muted">↻</span>
                      )}
                      {/* Written offline: on this device, not yet in the
                          database. Saying so is kinder than letting it look
                          identical to a row that is safely stored. */}
                      {isPendingExpense(expense) && (
                        <span className="ml-1.5 text-xs text-warn-text">
                          {t('expenses.waitingToSync')}
                        </span>
                      )}
                    </p>
                    {/* Same fallback the donut slices by, so a row reads as
                        the slice it lands in. */}
                    {(expense.label ?? expense.note) && (
                      <p className="truncate text-xs text-muted">{expense.label ?? expense.note}</p>
                    )}
                  </div>
                  <Money
                    cents={expense.amount_cents}
                    currency={currency}
                    locale={locale}
                    className="text-sm font-medium tabular-nums"
                  />
                  <RowAction
                    aria-label={t('expenses.editCategory', { name: expense.category?.name ?? t('expenses.expense') })}
                    onClick={() => onEdit(expense)}
                  >
                    {t('common.edit')}
                  </RowAction>
                  <RowAction
                    tone="destructive"
                    aria-label={t('expenses.deleteCategory', { name: expense.category?.name ?? t('expenses.expense') })}
                    onClick={() => setPendingDelete(expense)}
                  >
                    {t('common.delete')}
                  </RowAction>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('expenses.deleteConfirmTitle')}
        description={
          pendingDelete && (
            <>
              {pendingDelete.category?.name ?? t('expenses.uncategorized')} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={currency} locale={locale} />
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  )
}
