import { percentOf } from '@/lib/money'

export type BudgetLevel = 'none' | 'ok' | 'warning' | 'over'

const WARNING_THRESHOLD = 80

export function budgetLevel(spentCents: number, budgetCents: number | null): BudgetLevel {
  if (!budgetCents || budgetCents <= 0) return 'none'

  const pct = percentOf(spentCents, budgetCents)
  if (pct >= 100) return 'over'
  if (pct >= WARNING_THRESHOLD) return 'warning'
  return 'ok'
}

export function budgetPercent(spentCents: number, budgetCents: number | null): number {
  if (!budgetCents || budgetCents <= 0) return 0
  return percentOf(spentCents, budgetCents)
}
