import { useState } from 'react'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card, CardLabel } from '@/components/Card'
import { Money } from '@/components/Money'
import { projectSavings } from '@/domain/projection'
import { sumCents } from '@/lib/money'
import { currentMonthKey } from '@/lib/dates'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'
import { useRecurringRules, useDeleteRule } from '@/features/recurring/useRecurringRules'
import { RecurringForm } from '@/features/recurring/RecurringForm'
import type { RecurringRule } from '@/lib/types'

const IMPACT_MONTHS = 12

export function LoansPage() {
  const month = currentMonthKey()
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: balance, isLoading: balanceLoading } = useSavingsBalance(month)
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)

  if (isLoading || balanceLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load loans.</p>

  const loans = (rules ?? []).filter((r) => r.is_loan)
  // Mirrors ensure_recurring_materialized's own eligibility check: active,
  // and this month falls within [start_month, end_month or unbounded].
  const activeLoans = loans.filter(
    (r) => r.is_active && r.start_month <= month && (!r.end_month || r.end_month >= month),
  )
  const totalMonthlyLoanCents = sumCents(activeLoans.map((r) => r.amount_cents))

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? 'Unknown'

  // "Without these loans" runs the same average pace with the loan payments
  // added back in, and diffs it against the real pace (which already
  // reflects them, since a materialized loan expense reduces spent_cents
  // like any other expense) at a fixed 12-month horizon.
  const withLoans = balance
    ? projectSavings(balance.total_cents, balance.avg_monthly_save_cents, IMPACT_MONTHS)
    : []
  const withoutLoans = balance
    ? projectSavings(
        balance.total_cents,
        balance.avg_monthly_save_cents + totalMonthlyLoanCents,
        IMPACT_MONTHS,
      )
    : []
  const impactCents =
    withoutLoans.length > 0 && withLoans.length > 0
      ? withoutLoans[withoutLoans.length - 1].balanceCents - withLoans[withLoans.length - 1].balanceCents
      : 0

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Loans"
        subtitle={
          totalMonthlyLoanCents > 0 ? (
            <>
              Total monthly payment{' '}
              <span className="font-medium text-ink">
                <Money cents={totalMonthlyLoanCents} currency={settings.currency} locale={settings.locale} />
              </span>
            </>
          ) : undefined
        }
        action={<Button onClick={() => setEditing('new')}>Add loan</Button>}
      />

      {loans.length === 0 ? (
        <EmptyState
          title="No loans yet"
          description="Add a car loan, a personal loan, or any other credit payment to see how it affects your monthly expenses and savings."
          action={<Button onClick={() => setEditing('new')}>Add loan</Button>}
        />
      ) : (
        <>
          {totalMonthlyLoanCents > 0 && (
            <Card stagger={1}>
              <CardLabel>Without these loans, in {IMPACT_MONTHS} months</CardLabel>
              <p className="text-2xl font-semibold tabular-nums text-good">
                +<Money cents={impactCents} currency={settings.currency} locale={settings.locale} />
              </p>
              <p className="text-xs text-muted">
                Based on your average savings pace of{' '}
                <Money
                  cents={balance?.avg_monthly_save_cents ?? 0}
                  currency={settings.currency}
                  locale={settings.locale}
                />{' '}
                a month, which already reflects these payments.
              </p>
            </Card>
          )}

          <Card variant="flush">
            <ul className="divide-y divide-slate-200">
              {loans.map((rule) => (
                <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {rule.label}
                      {!rule.is_active && <span className="ml-2 text-xs text-muted">(paused)</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {nameOf(rule.category_id)} · day {rule.day_of_month}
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
        </>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New loan' : 'Edit loan'}
        onClose={() => setEditing(null)}
      >
        <RecurringForm
          rule={editing && editing !== 'new' ? editing : undefined}
          defaultIsLoan
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this loan?"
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
