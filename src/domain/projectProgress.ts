import { percentOf } from '@/lib/money'

/**
 * Deliberately not budgetStatus's BudgetLevel. A category budget and a project
 * target look alike but mean opposite things at 100%: spending your whole Food
 * budget is a warning, whereas reaching your driving licence's expected cost is
 * the project finishing. Hence a distinct `complete` state, and `over` only
 * once spending passes the target rather than at it.
 */
export type ProjectStatus = 'none' | 'ok' | 'warning' | 'complete' | 'over'

const WARNING_THRESHOLD = 80

export type ProjectProgress = {
  status: ProjectStatus
  /** 0-100+, uncapped so callers can show "140%"; clamp before setting a width. */
  percent: number
  /** Left before hitting the target; null when there is no target. */
  remaining_cents: number | null
  /** How far past the target, 0 when at or under it. */
  over_cents: number
}

export function projectProgress(
  spentCents: number,
  targetCents: number | null,
): ProjectProgress {
  if (!targetCents || targetCents <= 0) {
    return { status: 'none', percent: 0, remaining_cents: null, over_cents: 0 }
  }

  const percent = percentOf(spentCents, targetCents)
  const remaining_cents = Math.max(0, targetCents - spentCents)
  const over_cents = Math.max(0, spentCents - targetCents)

  const status: ProjectStatus =
    over_cents > 0
      ? 'over'
      : remaining_cents === 0
        ? 'complete'
        : percent >= WARNING_THRESHOLD
          ? 'warning'
          : 'ok'

  return { status, percent, remaining_cents, over_cents }
}
