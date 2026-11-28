import { Link } from 'react-router-dom'
import { Money } from '@/components/Money'
import { Card, CardTitle } from '@/components/Card'
import { budgetLevel, budgetPercent } from '@/domain/budgetStatus'
import { useTranslation } from '@/lib/i18n'
import type { DashboardPayload } from '@/lib/types'

const BAR_COLOR = {
  ok: 'bg-good',
  warning: 'bg-warn',
  over: 'bg-bad',
  none: 'bg-line-strong',
} as const

/**
 * Budget progress per category. With `top`, only the categories closest to
 * their limit, with a link to the full Budgets page — how Home shows it.
 */
export function BudgetBars({ data, top, seeAllHref }: { data: DashboardPayload; top?: number; seeAllHref?: string }) {
  const { t } = useTranslation()
  const { currency, locale } = data
  const all = data.categories.filter((c) => c.budget_cents && c.budget_cents > 0)
  const budgeted = top
    ? [...all].sort((a, b) => budgetPercent(b.spent_cents, b.budget_cents) - budgetPercent(a.spent_cents, a.budget_cents)).slice(0, top)
    : all
  const unbudgeted = top ? [] : data.categories.filter((c) => !c.budget_cents || c.budget_cents <= 0)

  return (
    <Card stagger={3}>
      <CardTitle
        action={
          seeAllHref && (
            <Link to={seeAllHref} className="text-sm font-semibold text-accent-ink hover:opacity-80">
              {t('home.seeAll')}
            </Link>
          )
        }
      >
        {t('budgets.title')}
      </CardTitle>

      {budgeted.length === 0 ? (
        <p className="text-sm text-muted">{t('dashboard.noBudgetsSet')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((category) => {
            const level = budgetLevel(category.spent_cents, category.budget_cents)
            const pct = Math.round(budgetPercent(category.spent_cents, category.budget_cents))

            return (
              <li key={category.category_id} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span>{category.name}</span>
                  <span className="tabular-nums text-muted">
                    <Money cents={category.spent_cents} currency={currency} locale={locale} />
                    {' / '}
                    <Money cents={category.budget_cents ?? 0} currency={currency} locale={locale} />
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t('dashboard.categoryBudgetUsage', { name: category.name })}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  data-level={level}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  {/* Grows into place on load and eases whenever spending
                      moves it, so a budget filling up is something you see
                      happen rather than something you notice changed. */}
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[level]}`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {unbudgeted.length > 0 && (
        <p data-testid="unbudgeted" className="border-t border-line pt-3 text-xs text-muted">
          {t('dashboard.noBudgetPrefix')} {unbudgeted.map((c) => c.name).join(', ')}
        </p>
      )}
    </Card>
  )
}
