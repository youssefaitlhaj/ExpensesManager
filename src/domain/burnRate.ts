import { daysInMonth, isSameMonth, toMonthKey, type MonthKey } from '@/lib/dates'
import { splitRemaining } from './savings'

export type MonthPhase = 'past' | 'current' | 'future'

export type BurnRateInput = {
  month: MonthKey
  today: Date
  salaryCents: number
  spentCents: number
  savePercent: number
  /**
   * Overrides the fun-money split driving safePerDayCents. The dashboard's
   * own fun_cents anticipates budgeted-but-not-yet-spent essential
   * categories as already committed (see month_dashboard), which this
   * function has no way to derive from spentCents alone -- passing it
   * through keeps "Safe per day" consistent with the Monthly Fun figure
   * shown elsewhere on the same dashboard. Falls back to splitRemaining's
   * own (actual-spend-only) figure when omitted.
   */
  funCentsOverride?: number
}

export type BurnRate = {
  phase: MonthPhase
  daysInMonth: number
  daysElapsed: number
  daysRemaining: number
  dailyBurnCents: number
  safePerDayCents: number
  projectedTotalCents: number
  funCents: number
  isOverPace: boolean
}

function phaseOf(month: MonthKey, today: Date): MonthPhase {
  if (isSameMonth(month, today)) return 'current'
  return month < toMonthKey(today) ? 'past' : 'future'
}

/**
 * Burn rate for a month. Days elapsed includes today, because money spent today
 * has already been spent — excluding it would understate the daily rate on the 1st.
 *
 * "Safe per day" spreads the fun bucket over the days left: spend that much a day
 * and the save bucket survives the month intact. Over-pace means the projection
 * runs past the salary itself — the month ends in the red.
 */
export function computeBurnRate(input: BurnRateInput): BurnRate {
  const { month, today, salaryCents, spentCents, savePercent, funCentsOverride } = input

  const phase = phaseOf(month, today)
  const total = daysInMonth(month)

  const daysElapsed = phase === 'past' ? total : phase === 'future' ? 0 : today.getDate()
  const daysRemaining = total - daysElapsed

  const dailyBurnCents = daysElapsed > 0 ? Math.round(spentCents / daysElapsed) : 0

  const projectedTotalCents =
    phase === 'current' ? dailyBurnCents * total : phase === 'past' ? spentCents : 0

  const funCents = funCentsOverride ?? splitRemaining(salaryCents, spentCents, savePercent).funCents
  const safePerDayCents = daysRemaining > 0 ? Math.floor(funCents / daysRemaining) : 0

  const isOverPace = phase === 'future' ? false : projectedTotalCents > salaryCents

  return {
    phase,
    daysInMonth: total,
    daysElapsed,
    daysRemaining,
    dailyBurnCents,
    safePerDayCents,
    projectedTotalCents,
    funCents,
    isOverPace,
  }
}
