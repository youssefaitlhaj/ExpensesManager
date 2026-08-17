import { useState } from 'react'
import { Card } from '@/components/Card'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money } from '@/components/Money'
import { RowAction } from '@/components/RowAction'
import { useTranslation } from '@/lib/i18n'
import type { ProjectExpense } from '@/lib/types'

type Props = {
  expenses: ProjectExpense[]
  currency: string
  locale: string
  onEdit: (expense: ProjectExpense) => void
  onDelete: (id: string) => void
}

/**
 * Flat and newest-first, unlike ExpenseList's day groups. A project's ledger is
 * a dozen entries spread over months, so grouping by day would produce a header
 * per row; the date belongs on the row itself here.
 */
export function ProjectExpenseList({ expenses, currency, locale, onEdit, onDelete }: Props) {
  const { t } = useTranslation()
  const [pendingDelete, setPendingDelete] = useState<ProjectExpense | null>(null)

  const formatDay = (day: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
      new Date(`${day}T00:00:00`),
    )

  return (
    <>
      <Card variant="flush">
        <ul className="divide-y divide-slate-100">
          {expenses.map((expense) => (
            <li key={expense.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{expense.label}</p>
                <p className="truncate text-xs text-muted">
                  {formatDay(expense.occurred_on)}
                  {expense.note && ` — ${expense.note}`}
                </p>
              </div>
              <Money
                cents={expense.amount_cents}
                currency={currency}
                locale={locale}
                className="text-sm font-medium tabular-nums"
              />
              <RowAction aria-label={t('projects.editExpenseLabel', { label: expense.label })} onClick={() => onEdit(expense)}>
                {t('common.edit')}
              </RowAction>
              <RowAction
                tone="destructive"
                aria-label={t('projects.deleteExpenseLabel', { label: expense.label })}
                onClick={() => setPendingDelete(expense)}
              >
                {t('common.delete')}
              </RowAction>
            </li>
          ))}
        </ul>
      </Card>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('projects.deleteExpenseTitle')}
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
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
