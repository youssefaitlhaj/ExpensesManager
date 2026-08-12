import { Money } from '@/components/Money'
import { Card, CardTitle } from '@/components/Card'
import { budgetLevel, budgetPercent } from '@/domain/budgetStatus'
import { useTranslation } from '@/lib/i18n'
import type { DashboardPayload } from '@/lib/types'

const BAR_COLOR = {
  ok: 'bg-good',
  warning: 'bg-warn',
  over: 'bg-bad',
  none: 'bg-slate-300',
} as const

/**
 * Fun spending is tracked against the Monthly Fun allowance -- your own
 * fun_budget_cents override if you've set one on the Budgets page, else the
 * auto-computed recommendation (fun_cents) from the save/fun split.
 * Fun-flagged categories never appear in BudgetBars, so this is the only
 * place their spending is visible in aggregate. Reuses budgetLevel/
 * budgetPercent (spend vs. a cap) since the allowance plays exactly that
 * role here.
 */
export function FunSpendingCard({ data }: { data: DashboardPayload }) {
  const { t } = useTranslation()
  const { currency, locale, fun_spent_cents: spent, fun_cents: recommended, fun_budget_cents } = data
  const allowance = fun_budget_cents ?? recommended
  const level = budgetLevel(spent, allowance)
  const pct = Math.round(budgetPercent(spent, allowance))

  return (
    <Card stagger={6}>
      <CardTitle>{t('dashboard.funSpending')}</CardTitle>

      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-sm">
          <span>{fun_budget_cents != null ? t('dashboard.thisMonthBudget') : t('dashboard.thisMonthRecommended')}</span>
          <span className="tabular-nums text-muted">
            <Money cents={spent} currency={currency} locale={locale} />
            {' / '}
            <Money cents={allowance} currency={currency} locale={locale} />
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t('dashboard.funSpendingUsage')}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          data-level={level}
          className="h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[level]}`}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
      </div>

      {data.fun_categories.length > 0 ? (
        <ul className="flex flex-col gap-1.5 border-t border-slate-100 pt-3 text-sm">
          {data.fun_categories.map((category) => (
            <li key={category.category_id} className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                {category.name}
              </span>
              <Money
                cents={category.spent_cents}
                currency={currency}
                locale={locale}
                className="tabular-nums text-muted"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-slate-100 pt-3 text-xs text-muted">
          {t('dashboard.noFunSpending')}
        </p>
      )}
    </Card>
  )
}
