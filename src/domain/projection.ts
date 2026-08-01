export type ProjectionPoint = { month: number; balanceCents: number }

/**
 * Linear projection: `months` points (month 1..months), each assuming a
 * constant monthlySaveCents added on top of startCents every month. Pure, no
 * I/O -- the one primitive behind the savings chart, the loan-impact
 * comparison, and the what-if sandbox, so "what will I have saved" is
 * answered the same way everywhere it's asked. A negative monthlySaveCents
 * projects a shrinking balance, which is the correct answer for an
 * overspending pace, not an error case.
 */
export function projectSavings(
  startCents: number,
  monthlySaveCents: number,
  months: number,
): ProjectionPoint[] {
  const points: ProjectionPoint[] = []
  for (let month = 1; month <= months; month++) {
    points.push({ month, balanceCents: startCents + monthlySaveCents * month })
  }
  return points
}
