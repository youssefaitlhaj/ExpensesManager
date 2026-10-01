import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { InsightsCard } from './InsightsCard'
import type { InsightExpense } from '@/domain/insights'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 0,
  fixed_cents: 0,
  variable_cents: 0,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 500000,
  save_cents: 300000,
  fun_cents: 200000,
  fun_budget_cents: null,
  categories: [],
  fun_categories: [],
}

const today = new Date(2026, 6, 15)
const names = new Map([
  ['food', 'Groceries'],
  ['transport', 'Transport'],
  ['shopping', 'Shopping'],
])

let id = 0
const spend = (occurred_on: string, amount_cents: number, category_id: string, label: string | null = null): InsightExpense => ({
  id: `e${++id}`,
  occurred_on,
  amount_cents,
  category_id,
  label,
  recurring_rule_id: null,
})

const usualMonths = ['2026-04', '2026-05', '2026-06'].flatMap((m) => [
  spend(`${m}-05`, 10000, 'food'),
  spend(`${m}-10`, 10000, 'transport'),
])

describe('InsightsCard', () => {
  it('renders nothing when there is nothing worth saying', () => {
    const { container } = render(<InsightsCard data={data} history={[]} categoryNames={names} today={today} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('names the category and the amount, worst news first', () => {
    render(
      <InsightsCard
        data={{
          ...data,
          categories: [{ category_id: 'food', name: 'Groceries', color: '#000', spent_cents: 30000, budget_cents: 25000 }],
        }}
        history={[...usualMonths, spend('2026-07-05', 30000, 'food'), spend('2026-07-10', 10000, 'transport')]}
        categoryNames={names}
        today={today}
      />,
    )

    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Groceries is $50.00 over budget.')
    expect(items[0]).toHaveAttribute('data-tone', 'bad')
    expect(screen.getByText('Compared with the same days of your last 3 months.')).toBeInTheDocument()
  })

  it('celebrates a category with nothing spent, using its name from the category list', () => {
    render(
      <InsightsCard
        data={data}
        history={[...usualMonths, spend('2026-07-05', 10000, 'food')]}
        categoryNames={names}
        today={today}
      />,
    )
    expect(screen.getByText('Transport: $100.00 less than usual.')).toBeInTheDocument()
  })

  it('describes a big one-off expense by its label', () => {
    render(
      <InsightsCard
        data={data}
        history={[
          ...usualMonths,
          spend('2026-07-05', 10000, 'food'),
          spend('2026-07-10', 10000, 'transport'),
          spend('2026-07-08', 32000, 'shopping', 'TV'),
        ]}
        categoryNames={names}
        today={today}
      />,
    )
    expect(screen.getByText('$320.00 for TV is your largest one-off expense since April 2026.')).toBeInTheDocument()
  })

  it('shows at most four insights', () => {
    const budgets = ['a', 'b', 'c', 'd', 'e'].map((c) => ({
      category_id: c,
      name: c,
      color: '#000',
      spent_cents: 2000,
      budget_cents: 1000,
    }))
    render(<InsightsCard data={{ ...data, categories: budgets }} history={[]} categoryNames={names} today={today} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
  })
})
