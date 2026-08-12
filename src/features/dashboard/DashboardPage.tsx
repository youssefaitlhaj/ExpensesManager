import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { PageSkeleton } from '@/components/Skeleton'
import { useTranslation } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useMonthDashboard } from './useMonthDashboard'
import { SummaryCard } from './SummaryCard'
import { BurnRateCard } from './BurnRateCard'
import { CategoryDonut } from './CategoryDonut'
import { BudgetBars } from './BudgetBars'
import { SavingsBalanceCard } from './SavingsBalanceCard'
import { FunSpendingCard } from './FunSpendingCard'

export function DashboardPage() {
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { data, isLoading, error } = useMonthDashboard(month)

  if (isLoading) return <PageSkeleton rows={4} />
  if (error || !data) {
    return <p role="alert" className="text-bad">{t('dashboard.loadError')}</p>
  }

  if (data.salary_cents === 0 && data.spent_cents === 0) {
    return (
      <EmptyState
        title={t('dashboard.setSalary')}
        description={t('dashboard.setSalaryDescription')}
        action={
          <Link
            to={`/settings?month=${month}`}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-card transition hover:bg-accent-soft active:scale-[0.97]"
          >
            {t('dashboard.goToSettings')}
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
      <FunSpendingCard data={data} />
    </div>
  )
}
