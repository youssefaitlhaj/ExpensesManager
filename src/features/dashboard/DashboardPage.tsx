import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useMonthDashboard } from './useMonthDashboard'
import { SummaryCard } from './SummaryCard'
import { BurnRateCard } from './BurnRateCard'
import { CategoryDonut } from './CategoryDonut'
import { BudgetBars } from './BudgetBars'
import { SavingsBalanceCard } from './SavingsBalanceCard'

export function DashboardPage() {
  const { month } = useMonthParam()
  const { data, isLoading, error } = useMonthDashboard(month)

  if (isLoading) return <p role="status" className="text-muted">Loading…</p>
  if (error || !data) {
    return <p role="alert" className="text-bad">Could not load the dashboard.</p>
  }

  if (data.salary_cents === 0 && data.spent_cents === 0) {
    return (
      <EmptyState
        title="Set your salary"
        description="Add this month's salary and your first expense to see the breakdown."
        action={
          <Link
            to={`/settings?month=${month}`}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white"
          >
            Go to settings
          </Link>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <SummaryCard data={data} />
      <BurnRateCard data={data} />
      <SavingsBalanceCard month={month} currency={data.currency} locale={data.locale} />
      <CategoryDonut data={data} />
      <BudgetBars data={data} />
    </div>
  )
}
