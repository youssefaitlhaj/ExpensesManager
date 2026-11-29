import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { PageSkeleton } from '@/components/Skeleton'
import { useTranslation } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useMonthDashboard } from './useMonthDashboard'
import { HomeHero } from './HomeHero'
import { CategoryDonut } from './CategoryDonut'
import { BudgetBars } from './BudgetBars'
import { InsightsCard } from './InsightsCard'
import { useCategories } from '@/features/categories/useCategories'
import { PageHeader } from '@/components/PageHeader'
import { useExpenseHistory } from '@/features/expenses/useExpenseHistory'
import type { Category, DashboardPayload } from '@/lib/types'

export function DashboardPage() {
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { data, isLoading, error } = useMonthDashboard(month)
  const { data: history } = useExpenseHistory(month)
  const { data: categories } = useCategories()

  if (isLoading) return <PageSkeleton rows={4} />
  if (error || !data) {
    return <p role="alert" className="text-bad">{t('dashboard.loadError')}</p>
  }

  if (data.salary_cents === 0 && data.spent_cents === 0) {
    return (
      <div className="flex flex-col gap-4">
      <PageHeader title={t('nav.dashboard')} />
      <EmptyState
        title={t('dashboard.setSalary')}
        description={t('dashboard.setSalaryDescription')}
        action={
          <Link
            to={`/settings?month=${month}`}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-on-accent shadow-card transition hover:bg-accent-deep active:scale-[0.97]"
          >
            {t('dashboard.goToSettings')}
          </Link>
        }
      />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <PageHeader title={t('nav.dashboard')} />
      {/* One clear focus: what's left this month. Then what changed and the
          budgets closest to their limit, then where the money went. The
          savings balance lives on Savings, the month-by-month bars on
          Forecast, and fun money on Budgets. */}
      <HomeHero data={data} />
      {/* Insights renders nothing on a quiet month; budgets then take the full row. */}
      <div className="grid gap-4 md:grid-cols-2 md:items-start md:gap-5 md:[&>:only-child]:col-span-2">
        <InsightsCard data={data} history={history ?? []} categoryNames={namesOf(data, categories ?? [])} />
        <BudgetBars data={data} top={3} seeAllHref={`/budgets?month=${month}`} />
      </div>
      <CategoryDonut data={data} />
    </div>
  )
}

/** The payload's names cover this month's categories even if archived since;
 *  the category list covers the ones with nothing spent this month. */
function namesOf(data: DashboardPayload, categories: Category[]): Map<string, string> {
  const names = new Map(categories.map((c) => [c.id, c.name]))
  for (const c of [...data.categories, ...data.fun_categories]) names.set(c.category_id, c.name)
  return names
}
