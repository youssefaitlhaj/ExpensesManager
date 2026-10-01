import { addMonths, daysInMonth, monthOf, toMonthKey, type MonthKey } from '@/lib/dates'
import type { Expense } from '@/lib/types'

export type InsightExpense = Pick<
  Expense,
  'id' | 'category_id' | 'amount_cents' | 'occurred_on' | 'label' | 'recurring_rule_id'
>

/** An essential category's budget for the month and what it has spent. */
export type InsightBudget = { categoryId: string; budgetCents: number; spentCents: number }

export type InsightTone = 'bad' | 'warn' | 'info' | 'good'

export type Insight =
  | { kind: 'budgetOver'; tone: 'bad'; categoryId: string; amountCents: number }
  | { kind: 'budgetPace'; tone: 'warn'; categoryId: string; amountCents: number }
  | { kind: 'totalAbove'; tone: 'warn'; amountCents: number; percent: number }
  | { kind: 'categoryAbove'; tone: 'warn'; categoryId: string; amountCents: number; percent: number }
  | {
      kind: 'bigExpense'
      tone: 'info'
      categoryId: string
      expenseId: string
      label: string | null
      amountCents: number
      /** The first month the expense was compared against. */
      sinceMonth: MonthKey
    }
  | { kind: 'totalBelow'; tone: 'good'; amountCents: number }
  | { kind: 'categoryBelow'; tone: 'good'; categoryId: string; amountCents: number }

export type InsightsInput = {
  month: MonthKey
  today: Date
  /** Every expense through the end of `month`, as the dashboard already loads it. */
  history: InsightExpense[]
  budgets: InsightBudget[]
}

/** How many earlier months "usual" averages over. */
const BASELINE_MONTHS = 3
/** Fewer than this and one odd month would pass for a habit. */
const MIN_BASELINE_MONTHS = 2
/** How far back a one-off expense has to be the largest. */
const BIG_EXPENSE_LOOKBACK = 6
/** Before this day a single shop dominates any projection or comparison. */
const MIN_DAYS_ELAPSED = 7

const CATEGORY_SWING = 0.3
const TOTAL_SWING = 0.15
/** Differences under this share of a usual month's spending are noise. Being
 *  relative to the household's own spending keeps it right in any currency. */
const MIN_DIFF_SHARE = 0.05
const BIG_EXPENSE_SHARE = 0.1

const TIER: Record<Insight['kind'], number> = {
  budgetOver: 0,
  budgetPace: 1,
  totalAbove: 2,
  categoryAbove: 2,
  bigExpense: 3,
  totalBelow: 4,
  categoryBelow: 4,
}

const dayOf = (isoDate: string) => Number(isoDate.slice(8, 10))

/**
 * What is worth pointing out about a month, most pressing first.
 *
 * In the month under way, spending is compared with the same days of earlier
 * months -- the 15th against the 15ths -- so a half-finished month never looks
 * thrifty next to whole ones. A finished month is compared whole. Recurring
 * charges are left out of projections and outliers: rent on the 1st is neither
 * a pace nor a surprise.
 */
export function computeInsights({ month, today, history, budgets }: InsightsInput): Insight[] {
  const thisMonth = toMonthKey(today)
  if (month > thisMonth) return []

  const isCurrent = month === thisMonth
  const daysElapsed = isCurrent ? today.getDate() : daysInMonth(month)
  const settled = daysElapsed >= MIN_DAYS_ELAPSED
  // Days 1..cutoff of any month are compared; a shorter month just stops early.
  const cutoff = isCurrent ? daysElapsed : 31
  const inWindow = (e: InsightExpense, m: MonthKey) => monthOf(e.occurred_on) === m && dayOf(e.occurred_on) <= cutoff

  const insights: Insight[] = []

  for (const budget of budgets) {
    if (budget.budgetCents <= 0) continue
    if (budget.spentCents > budget.budgetCents) {
      insights.push({
        kind: 'budgetOver',
        tone: 'bad',
        categoryId: budget.categoryId,
        amountCents: budget.spentCents - budget.budgetCents,
      })
    } else if (isCurrent && settled) {
      const projected = projectCategory(history, budget.categoryId, month, daysElapsed)
      if (projected > budget.budgetCents) {
        insights.push({
          kind: 'budgetPace',
          tone: 'warn',
          categoryId: budget.categoryId,
          amountCents: projected - budget.budgetCents,
        })
      }
    }
  }

  const firstMonth = history.reduce<MonthKey | null>((first, e) => {
    const m = monthOf(e.occurred_on)
    return first === null || m < first ? m : first
  }, null)
  const baselineMonths = earlierMonths(month, BASELINE_MONTHS, firstMonth)

  if (settled && baselineMonths.length >= MIN_BASELINE_MONTHS) {
    const current = totalsByCategory(history.filter((e) => inWindow(e, month)))
    const baseline = baselineMonths.map((m) => totalsByCategory(history.filter((e) => inWindow(e, m))))

    const usualTotal = average(baseline.map(sumValues))
    const minDiff = Math.max(1, Math.round(usualTotal * MIN_DIFF_SHARE))

    const total = sumValues(current)
    if (usualTotal > 0 && total - usualTotal >= minDiff && total >= usualTotal * (1 + TOTAL_SWING)) {
      insights.push({
        kind: 'totalAbove',
        tone: 'warn',
        amountCents: Math.round(total - usualTotal),
        percent: Math.round(((total - usualTotal) / usualTotal) * 100),
      })
    } else if (usualTotal - total >= minDiff && total <= usualTotal * (1 - TOTAL_SWING)) {
      insights.push({ kind: 'totalBelow', tone: 'good', amountCents: Math.round(usualTotal - total) })
    }

    const categoryFirstMonth = new Map<string, MonthKey>()
    for (const e of history) {
      const m = monthOf(e.occurred_on)
      const known = categoryFirstMonth.get(e.category_id)
      if (!known || m < known) categoryFirstMonth.set(e.category_id, m)
    }

    for (const [categoryId, since] of categoryFirstMonth) {
      // Only the months the category existed in count towards its usual, and
      // there must be enough of them for a usual to exist at all.
      const counted = baselineMonths.flatMap((m, i) => (m >= since ? [baseline[i].get(categoryId) ?? 0] : []))
      if (counted.length < MIN_BASELINE_MONTHS) continue

      const usual = average(counted)
      if (usual <= 0) continue
      const spent = current.get(categoryId) ?? 0

      if (spent - usual >= minDiff && spent >= usual * (1 + CATEGORY_SWING)) {
        insights.push({
          kind: 'categoryAbove',
          tone: 'warn',
          categoryId,
          amountCents: Math.round(spent - usual),
          percent: Math.round(((spent - usual) / usual) * 100),
        })
      } else if (usual - spent >= minDiff && spent <= usual * (1 - CATEGORY_SWING)) {
        insights.push({ kind: 'categoryBelow', tone: 'good', categoryId, amountCents: Math.round(usual - spent) })
      }
    }

    const big = biggestOneOff(history, month, inWindow, firstMonth, usualTotal * BIG_EXPENSE_SHARE)
    if (big) insights.push(big)
  }

  return insights.sort((a, b) => TIER[a.kind] - TIER[b.kind] || b.amountCents - a.amountCents)
}

/** Recurring charges count once, as they land; only one-off spending so far is
 *  stretched over the whole month. */
function projectCategory(history: InsightExpense[], categoryId: string, month: MonthKey, daysElapsed: number): number {
  let fixed = 0
  let variableSoFar = 0
  for (const e of history) {
    if (e.category_id !== categoryId || monthOf(e.occurred_on) !== month) continue
    if (e.recurring_rule_id) fixed += e.amount_cents
    else if (dayOf(e.occurred_on) <= daysElapsed) variableSoFar += e.amount_cents
  }
  return fixed + Math.round((variableSoFar * daysInMonth(month)) / daysElapsed)
}

function biggestOneOff(
  history: InsightExpense[],
  month: MonthKey,
  inWindow: (e: InsightExpense, m: MonthKey) => boolean,
  firstMonth: MonthKey | null,
  minAmount: number,
): Insight | null {
  const lookback = earlierMonths(month, BIG_EXPENSE_LOOKBACK, firstMonth)
  if (lookback.length < MIN_BASELINE_MONTHS) return null

  const since = lookback[lookback.length - 1]
  let previousMax = 0
  let candidate: InsightExpense | null = null
  for (const e of history) {
    if (e.recurring_rule_id) continue
    const m = monthOf(e.occurred_on)
    if (m >= since && m < month) previousMax = Math.max(previousMax, e.amount_cents)
    else if (inWindow(e, month) && (!candidate || e.amount_cents > candidate.amount_cents)) candidate = e
  }

  if (!candidate || candidate.amount_cents <= previousMax || candidate.amount_cents < minAmount) return null
  return {
    kind: 'bigExpense',
    tone: 'info',
    categoryId: candidate.category_id,
    expenseId: candidate.id,
    label: candidate.label,
    amountCents: candidate.amount_cents,
    sinceMonth: since,
  }
}

/** Up to `count` months before `month`, newest first, none before `firstMonth`. */
function earlierMonths(month: MonthKey, count: number, firstMonth: MonthKey | null): MonthKey[] {
  if (firstMonth === null) return []
  const months: MonthKey[] = []
  for (let i = 1; i <= count; i++) {
    const m = addMonths(month, -i)
    if (m < firstMonth) break
    months.push(m)
  }
  return months
}

function totalsByCategory(expenses: InsightExpense[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const e of expenses) totals.set(e.category_id, (totals.get(e.category_id) ?? 0) + e.amount_cents)
  return totals
}

function sumValues(totals: Map<string, number>): number {
  let sum = 0
  for (const value of totals.values()) sum += value
  return sum
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length
}
