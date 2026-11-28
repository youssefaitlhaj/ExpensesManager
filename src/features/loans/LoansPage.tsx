import { useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { splitRemaining } from '@/domain/savings'
import { projectSavings } from '@/domain/projection'
import { sumCents, formatMoney } from '@/lib/money'
import { currentMonthKey, todayISO } from '@/lib/dates'
import { localeForLanguage, useTranslation } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'
import { useMonthDashboard } from '@/features/dashboard/useMonthDashboard'
import { useRecurringRules, useDeleteRule } from '@/features/recurring/useRecurringRules'
import { RecurringForm } from '@/features/recurring/RecurringForm'
import { monthlyEquivalentCents, scheduleSummary } from '@/features/recurring/schedule'
import type { RecurringRule } from '@/lib/types'
import { chartColor } from '@/lib/theme'

const DEFAULT_IMPACT_MONTHS = 12

/**
 * Loans: recurring rules flagged as loans, with what they cost the month.
 * Shown inside Recurring under its Loans switch (`embedded`), which replaces
 * the page heading with a total and an add button.
 */
export function LoansPage({ embedded = false }: { embedded?: boolean }) {
  const { t, language } = useTranslation()
  const month = currentMonthKey()
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: balance, isLoading: balanceLoading } = useSavingsBalance(month)
  const { data: dashboard, isLoading: dashboardLoading } = useMonthDashboard(month)
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)
  const [impactMonths, setImpactMonths] = useState(DEFAULT_IMPACT_MONTHS)

  if (isLoading || balanceLoading || dashboardLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">{t('loans.loadError')}</p>

  const loans = (rules ?? []).filter((r) => r.is_loan)
  // Mirrors ensure_recurring_materialized's own eligibility check: active,
  // and this month falls within [start_month, end_month or unbounded].
  const activeLoans = loans.filter(
    (r) => r.is_active && r.start_month <= month && (!r.end_month || r.end_month >= month),
  )
  // A loan paid quarterly or weekly counts at its monthly average, so the
  // total and the projections below compare like with like.
  const totalMonthlyLoanCents = sumCents(activeLoans.map(monthlyEquivalentCents))

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? t('recurring.unknown')

  // Percent of salary consumed by loan payments this month.
  const salaryPct =
    dashboard && dashboard.salary_cents > 0
      ? Math.round((totalMonthlyLoanCents / dashboard.salary_cents) * 100)
      : null

  // "Without these loans" recomputes the same recommended save/fun split
  // with the loan payments subtracted back out of spending -- the same
  // technique the Forecast page's what-if sandbox uses. The real fun_cents
  // and save_cents already reflect the loans, since a materialized loan
  // expense reduces spent_cents like any other expense.
  const hypotheticalSpentCents = dashboard ? Math.max(0, dashboard.spent_cents - totalMonthlyLoanCents) : 0
  const hypotheticalSplit = dashboard
    ? splitRemaining(dashboard.salary_cents, hypotheticalSpentCents, dashboard.save_percent)
    : null
  const funDeltaCents = hypotheticalSplit && dashboard ? hypotheticalSplit.funCents - dashboard.fun_cents : 0
  const saveDeltaCents = hypotheticalSplit && dashboard ? hypotheticalSplit.saveCents - dashboard.save_cents : 0

  // Two projected lines from the current savings balance: the real pace
  // (already reflecting loan payments) vs. the same pace with loan payments
  // added back in, over a user-adjustable horizon.
  const withLoansLine = balance
    ? projectSavings(balance.total_cents, balance.avg_monthly_save_cents, impactMonths)
    : []
  const withoutLoansLine = balance
    ? projectSavings(
        balance.total_cents,
        balance.avg_monthly_save_cents + totalMonthlyLoanCents,
        impactMonths,
      )
    : []
  const impactChartData = balance
    ? [
        { month: 0, withLoans: balance.total_cents, withoutLoans: balance.total_cents },
        ...withLoansLine.map((point, i) => ({
          month: point.month,
          withLoans: point.balanceCents,
          withoutLoans: withoutLoansLine[i].balanceCents,
        })),
      ]
    : []

  return (
    <section className="flex flex-col gap-4">
      {embedded ? (
        <div className="flex items-center justify-between gap-3 px-0.5">
          <p className="text-sm text-muted">
            {totalMonthlyLoanCents > 0 && (
              <>
                {t('loans.totalMonthlyPayment')}{' '}
                <span className="font-semibold text-ink">
                  <Money cents={totalMonthlyLoanCents} currency={settings.currency} locale={settings.locale} />
                </span>
              </>
            )}
          </p>
          <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
            {t('loans.addLoan')}
          </Button>
        </div>
      ) : (
      <PageHeader
        title={t('loans.title')}
        subtitle={
          totalMonthlyLoanCents > 0 ? (
            <>
              {t('loans.totalMonthlyPayment')}{' '}
              <span className="font-medium text-ink">
                <Money cents={totalMonthlyLoanCents} currency={settings.currency} locale={settings.locale} />
              </span>
            </>
          ) : undefined
        }
        action={<Button onClick={() => setEditing('new')}>{t('loans.addLoan')}</Button>}
      />
      )}

      {loans.length === 0 ? (
        <EmptyState
          title={t('loans.noLoans')}
          description={t('loans.noLoansDescription')}
          action={<Button onClick={() => setEditing('new')}>{t('loans.addLoan')}</Button>}
        />
      ) : (
        <>
          {totalMonthlyLoanCents > 0 && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Card stagger={1}>
                  <CardLabel>{t('loans.salaryGoingToLoans')}</CardLabel>
                  <p className="text-xl font-semibold tabular-nums">
                    <Money cents={totalMonthlyLoanCents} currency={settings.currency} locale={settings.locale} />
                  </p>
                  <p className="text-xs text-muted">
                    {salaryPct === null ? t('loans.setSalaryHint') : t('loans.percentOfSalary', { pct: salaryPct })}
                  </p>
                </Card>

                <Card stagger={2}>
                  <CardLabel>{t('loans.funBudgetImpact')}</CardLabel>
                  <p className="text-xl font-semibold tabular-nums text-bad">
                    -<Money cents={funDeltaCents} currency={settings.currency} locale={settings.locale} />
                  </p>
                  <p className="text-xs text-muted">{t('loans.lessRecommendedFun')}</p>
                </Card>

                <Card stagger={3}>
                  <CardLabel>{t('loans.savingsImpact')}</CardLabel>
                  <p className="text-xl font-semibold tabular-nums text-bad">
                    -<Money cents={saveDeltaCents} currency={settings.currency} locale={settings.locale} />
                  </p>
                  <p className="text-xs text-muted">{t('loans.lessRecommendedSavings')}</p>
                </Card>
              </div>

              <Card stagger={4}>
                <CardTitle>{t('forecast.title')}</CardTitle>

                <MonthsSlider id="loans-impact-months" months={impactMonths} onChange={setImpactMonths} />

                <div className="grid grid-cols-2 gap-4 border-t border-line pt-3">
                  <div>
                    <CardLabel>{t('loans.withTheseLoans')}</CardLabel>
                    <p className="text-lg font-semibold tabular-nums">
                      <Money
                        cents={withLoansLine[withLoansLine.length - 1]?.balanceCents ?? 0}
                        currency={settings.currency}
                        locale={settings.locale}
                      />
                    </p>
                  </div>
                  <div>
                    <CardLabel>{t('loans.withoutTheseLoans')}</CardLabel>
                    <p className="text-lg font-semibold tabular-nums text-good">
                      <Money
                        cents={withoutLoansLine[withoutLoansLine.length - 1]?.balanceCents ?? 0}
                        currency={settings.currency}
                        locale={settings.locale}
                      />
                    </p>
                  </div>
                </div>

                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={impactChartData}>
                      <XAxis dataKey="month" hide />
                      <YAxis hide domain={['dataMin', 'dataMax']} />
                      <Tooltip
                        contentStyle={CHART_TOOLTIP_STYLE}
                        itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                        labelFormatter={(label) => t('forecast.monthN', { month: String(label ?? '') })}
                        formatter={(value, name) => [
                          formatMoney(Number(value ?? 0), settings.currency, settings.locale),
                          name === 'withLoans' ? t('loans.withTheseLoans') : t('loans.withoutTheseLoans'),
                        ]}
                      />
                      <Line type="monotone" dataKey="withLoans" stroke={chartColor.accent} strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="withoutLoans" stroke={chartColor.highlight} strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </>
          )}

          <Card variant="flush">
            <ul className="divide-y divide-line">
              {loans.map((rule) => (
                <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {rule.label}
                      {!rule.is_active && <span className="ml-2 text-xs text-muted">{t('recurring.paused')}</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {nameOf(rule.category_id)} · {scheduleSummary(rule, t, localeForLanguage(language), todayISO())}
                    </p>
                  </div>
                  <Money
                    cents={rule.amount_cents}
                    currency={settings.currency}
                    locale={settings.locale}
                    className="text-sm font-medium tabular-nums"
                  />
                  <RowAction onClick={() => setEditing(rule)}>{t('common.edit')}</RowAction>
                  <RowAction tone="destructive" onClick={() => setPendingDelete(rule)}>
                    {t('common.delete')}
                  </RowAction>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? t('loans.newLoan') : t('loans.editLoan')}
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
        title={t('loans.deleteConfirmTitle')}
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={settings.currency} locale={settings.locale} />.{' '}
              {t('recurring.deleteConfirmDescription')}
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
