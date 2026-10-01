import { Card, CardTitle } from '@/components/Card'
import { computeInsights, type Insight, type InsightExpense, type InsightTone } from '@/domain/insights'
import { isSameMonth, monthLabel } from '@/lib/dates'
import { useTranslation, type TFunction } from '@/lib/i18n'
import { formatMoney } from '@/lib/money'
import type { DashboardPayload } from '@/lib/types'

/** More than this and the card stops being a glance. */
const MAX_SHOWN = 4

const DOT: Record<InsightTone, string> = {
  bad: 'bg-bad',
  warn: 'bg-warn',
  info: 'bg-accent',
  good: 'bg-good',
}

type Props = {
  data: DashboardPayload
  history: InsightExpense[]
  /** Every category's name by id -- the dashboard payload omits categories
   *  with nothing spent, which is exactly when "less than usual" applies. */
  categoryNames: Map<string, string>
  today?: Date
}

export function InsightsCard({ data, history, categoryNames, today = new Date() }: Props) {
  const { t } = useTranslation()

  const insights = computeInsights({
    month: data.month,
    today,
    history,
    // Fun categories answer to the shared fun allowance, not a budget of their own.
    budgets: data.categories.flatMap((c) =>
      c.budget_cents && c.budget_cents > 0
        ? [{ categoryId: c.category_id, budgetCents: c.budget_cents, spentCents: c.spent_cents }]
        : [],
    ),
  }).slice(0, MAX_SHOWN)

  if (insights.length === 0) return null

  const comparesSoFar = isSameMonth(data.month, today)

  return (
    <Card stagger={2}>
      <CardTitle>{t('insights.title')}</CardTitle>
      <ul className="flex flex-col gap-2.5">
        {insights.map((insight) => (
          <li key={keyOf(insight)} data-tone={insight.tone} className="flex items-start gap-2.5 text-sm">
            <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[insight.tone]}`} />
            <span>{describe(insight, t, data, categoryNames)}</span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{comparesSoFar ? t('insights.comparedSoFar') : t('insights.comparedWhole')}</p>
    </Card>
  )
}

function keyOf(insight: Insight): string {
  return 'categoryId' in insight ? `${insight.kind}:${insight.categoryId}` : insight.kind
}

function describe(insight: Insight, t: TFunction, data: DashboardPayload, names: Map<string, string>): string {
  const amount = formatMoney(insight.amountCents, data.currency, data.locale)
  const name = 'categoryId' in insight ? (names.get(insight.categoryId) ?? t('insights.unknownCategory')) : ''

  switch (insight.kind) {
    case 'budgetOver':
      return t('insights.budgetOver', { name, amount })
    case 'budgetPace':
      return t('insights.budgetPace', { name, amount })
    case 'totalAbove':
      return t('insights.totalAbove', { amount, percent: insight.percent })
    case 'categoryAbove':
      return t('insights.categoryAbove', { name, amount, percent: insight.percent })
    case 'bigExpense':
      return t('insights.bigExpense', {
        amount,
        label: insight.label || name,
        month: monthLabel(insight.sinceMonth, data.locale),
      })
    case 'totalBelow':
      return t('insights.totalBelow', { amount })
    case 'categoryBelow':
      return t('insights.categoryBelow', { name, amount })
  }
}
