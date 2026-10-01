import { describe, it, expect } from 'vitest'
import { computeInsights, type InsightExpense, type InsightBudget } from './insights'

let nextId = 0
function spend(
  occurred_on: string,
  amount_cents: number,
  category_id = 'food',
  extra: Partial<InsightExpense> = {},
): InsightExpense {
  nextId += 1
  return { id: `e${nextId}`, occurred_on, amount_cents, category_id, label: null, recurring_rule_id: null, ...extra }
}

/** The same spending on the same days in each of the given months. */
function steadyMonths(months: string[], perMonth: (month: string) => InsightExpense[]): InsightExpense[] {
  return months.flatMap(perMonth)
}

const july = '2026-07-01'
const midJuly = new Date(2026, 6, 15)
const priorMonths = ['2026-04', '2026-05', '2026-06']

function baseline(month: string) {
  return [
    spend(`${month}-05`, 10000, 'food'),
    spend(`${month}-10`, 10000, 'transport'),
    spend(`${month}-25`, 10000, 'food'),
  ]
}

function run(history: InsightExpense[], budgets: InsightBudget[] = [], today = midJuly, month = july) {
  return computeInsights({ month, today, history, budgets })
}

describe('computeInsights — budgets', () => {
  it('reports a category already over its budget', () => {
    const insights = run([], [{ categoryId: 'food', budgetCents: 20000, spentCents: 25000 }])
    expect(insights).toContainEqual({ kind: 'budgetOver', tone: 'bad', categoryId: 'food', amountCents: 5000 })
  })

  it('warns when the pace of one-off spending will overrun the budget', () => {
    // 150.00 of one-off spending by the 15th of a 31-day month projects to 310.00.
    const history = [spend('2026-07-03', 15000, 'food')]
    const insights = run(history, [{ categoryId: 'food', budgetCents: 25000, spentCents: 15000 }])
    expect(insights).toContainEqual({ kind: 'budgetPace', tone: 'warn', categoryId: 'food', amountCents: 6000 })
  })

  it('does not project a recurring charge as if it repeated every day', () => {
    // Rent lands once on the 1st; only the 50.00 of one-off spending is extrapolated.
    const history = [
      spend('2026-07-01', 100000, 'housing', { recurring_rule_id: 'rent' }),
      spend('2026-07-10', 5000, 'housing'),
    ]
    const insights = run(history, [{ categoryId: 'housing', budgetCents: 120000, spentCents: 105000 }])
    expect(insights.find((i) => i.kind === 'budgetPace')).toBeUndefined()
  })

  it('stays quiet about pace in the first week, when one shop skews everything', () => {
    const history = [spend('2026-07-02', 15000, 'food')]
    const insights = run(history, [{ categoryId: 'food', budgetCents: 25000, spentCents: 15000 }], new Date(2026, 6, 3))
    expect(insights.find((i) => i.kind === 'budgetPace')).toBeUndefined()
  })

  it('only reports over-budget, not pace, for a finished month', () => {
    const history = [spend('2026-06-03', 15000, 'food')]
    const insights = run(history, [{ categoryId: 'food', budgetCents: 25000, spentCents: 15000 }], midJuly, '2026-06-01')
    expect(insights).toEqual([])
  })
})

describe('computeInsights — compared with usual', () => {
  it('flags a category well above the same point in the last three months', () => {
    const history = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-07-05', 10000, 'food'),
      spend('2026-07-12', 6000, 'food'),
      spend('2026-07-10', 10000, 'transport'),
    ]
    // Food by the 15th was 100.00 each month; now 160.00. The 25th's spend is not compared yet.
    expect(run(history)).toContainEqual({
      kind: 'categoryAbove',
      tone: 'warn',
      categoryId: 'food',
      amountCents: 6000,
      percent: 60,
    })
  })

  it('celebrates a category well below usual', () => {
    const history = [...steadyMonths(priorMonths, baseline), spend('2026-07-05', 10000, 'food')]
    expect(run(history)).toContainEqual({ kind: 'categoryBelow', tone: 'good', categoryId: 'transport', amountCents: 10000 })
  })

  it('compares overall spending in both directions', () => {
    const high = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-07-05', 10000, 'food'),
      spend('2026-07-10', 20000, 'transport'),
    ]
    expect(run(high)).toContainEqual({ kind: 'totalAbove', tone: 'warn', amountCents: 10000, percent: 50 })

    const low = [...steadyMonths(priorMonths, baseline), spend('2026-07-05', 10000, 'food')]
    expect(run(low)).toContainEqual({ kind: 'totalBelow', tone: 'good', amountCents: 10000 })
  })

  it('compares whole months once the month is over', () => {
    const history = [
      ...steadyMonths(['2026-03', '2026-04', '2026-05'], baseline),
      spend('2026-06-05', 10000, 'food'),
      spend('2026-06-25', 20000, 'food'),
      spend('2026-06-10', 10000, 'transport'),
    ]
    // Food was 200.00 a month; June ended at 300.00.
    expect(run(history, [], midJuly, '2026-06-01')).toContainEqual({
      kind: 'categoryAbove',
      tone: 'warn',
      categoryId: 'food',
      amountCents: 10000,
      percent: 50,
    })
  })

  it('needs two months of history before calling anything unusual', () => {
    const history = [...baseline('2026-06'), spend('2026-07-05', 50000, 'food')]
    expect(run(history).filter((i) => i.kind !== 'bigExpense')).toEqual([])
  })

  it('ignores differences too small to matter', () => {
    // Coffee doubles, but by 2.00 against 200.00 of usual spending by the 15th.
    const steady = (month: string) => [
      spend(`${month}-05`, 10000, 'food'),
      spend(`${month}-10`, 10000, 'transport'),
      spend(`${month}-11`, 200, 'coffee'),
    ]
    const history = [
      ...steadyMonths(priorMonths, steady),
      ...steady('2026-07'),
      spend('2026-07-12', 200, 'coffee'),
    ]
    expect(run(history)).toEqual([])
  })

  it('waits a week into the month before comparing', () => {
    const history = [...steadyMonths(priorMonths, baseline)]
    expect(run(history, [], new Date(2026, 6, 4))).toEqual([])
  })

  it('says nothing about a month that has not started', () => {
    const history = [...steadyMonths(priorMonths, baseline)]
    expect(run(history, [{ categoryId: 'food', budgetCents: 1, spentCents: 5 }], midJuly, '2026-08-01')).toEqual([])
  })
})

describe('computeInsights — big one-off expenses', () => {
  it('flags the largest one-off expense in the last six months', () => {
    const history = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-07-05', 10000, 'food'),
      spend('2026-07-10', 10000, 'transport'),
      spend('2026-07-08', 32000, 'shopping', { id: 'tv', label: 'TV' }),
    ]
    expect(run(history)).toContainEqual({
      kind: 'bigExpense',
      tone: 'info',
      categoryId: 'shopping',
      expenseId: 'tv',
      label: 'TV',
      amountCents: 32000,
      sinceMonth: '2026-04-01',
    })
  })

  it('does not count a recurring charge as a one-off', () => {
    const history = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-07-01', 90000, 'housing', { recurring_rule_id: 'rent' }),
    ]
    expect(run(history).find((i) => i.kind === 'bigExpense')).toBeUndefined()
  })

  it('does not flag an expense that only ties an earlier one', () => {
    const history = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-05-20', 32000, 'shopping'),
      spend('2026-07-08', 32000, 'shopping'),
    ]
    expect(run(history).find((i) => i.kind === 'bigExpense')).toBeUndefined()
  })
})

describe('computeInsights — ranking', () => {
  it('puts problems first, then outliers, then wins, larger amounts first', () => {
    const history = [
      ...steadyMonths(priorMonths, baseline),
      spend('2026-07-05', 16000, 'food'),
      spend('2026-07-08', 32000, 'shopping', { id: 'tv' }),
    ]
    const kinds = run(history, [
      { categoryId: 'food', budgetCents: 15000, spentCents: 16000 },
      { categoryId: 'fuel', budgetCents: 10000, spentCents: 12000 },
    ]).map((i) => `${i.kind}:${'categoryId' in i ? i.categoryId : ''}`)

    expect(kinds).toEqual([
      'budgetOver:fuel',
      'budgetOver:food',
      'totalAbove:',
      'categoryAbove:food',
      'bigExpense:shopping',
      'categoryBelow:transport',
    ])
  })
})
