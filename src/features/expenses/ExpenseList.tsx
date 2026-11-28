import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money } from '@/components/Money'
import { TrashIcon } from '@/components/icons'
import type { TFunction } from '@/lib/i18n'
import { todayISO } from '@/lib/dates'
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

/** "Today", "Yesterday", or "Thu 26 Nov". */
function dayLabel(day: string, locale: string, t: TFunction) {
  const today = todayISO()
  const yesterday = new Date(`${today}T00:00:00`)
  yesterday.setDate(yesterday.getDate() - 1)
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`
  if (day === today) return t('expenses.today')
  if (day === y) return t('expenses.yesterday')
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${day}T00:00:00`))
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
          <section key={day} role="group" aria-label={day}>
            <header className="flex items-center justify-between px-1 pb-2">
              <h3 className="text-[12.5px] font-semibold text-muted">{dayLabel(day, locale, t)}</h3>
              <span data-testid="day-subtotal" className="text-[12.5px] font-medium tabular-nums text-muted">
                <Money cents={sumCents(items.map((i) => i.amount_cents))} currency={currency} locale={locale} />
              </span>
            </header>

            <ul className="divide-y divide-line overflow-hidden rounded-[14px] border border-line bg-surface shadow-card">
              {items.map((expense) => (
                <li key={expense.id} className="flex items-center gap-1 pr-2">
                  {/* The whole row edits: a big target on a phone. */}
                  <button
                    type="button"
                    aria-label={t('expenses.editCategory', { name: expense.category?.name ?? t('expenses.expense') })}
                    onClick={() => onEdit(expense)}
                    className="flex min-h-[58px] min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition hover:bg-surface-2"
                  >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: expense.category?.color ?? 'rgb(var(--muted))' }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-medium">
                      {expense.label ?? expense.category?.name ?? t('expenses.uncategorized')}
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
                    <p className="truncate text-[13px] text-muted">
                      {[expense.label ? expense.category?.name : null, expense.note].filter(Boolean).join(' · ') ||
                        (expense.label ? '' : '\u00a0')}
                    </p>
                  </div>
                  <Money
                    cents={expense.amount_cents}
                    currency={currency}
                    locale={locale}
                    className="text-[15px] font-semibold tabular-nums"
                  />
                  </button>
                  <button
                    type="button"
                    aria-label={t('expenses.deleteCategory', { name: expense.category?.name ?? t('expenses.expense') })}
                    onClick={() => setPendingDelete(expense)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-bad/10 hover:text-bad"
                  >
                    <TrashIcon size={18} />
                  </button>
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
