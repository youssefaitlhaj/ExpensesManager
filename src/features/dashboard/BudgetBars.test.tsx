import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BudgetBars } from './BudgetBars'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 100000,
  fixed_cents: 0,
  variable_cents: 100000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 400000,
  save_cents: 240000,
  fun_cents: 160000,
  fun_budget_cents: null,
  categories: [
    { category_id: 'c1', name: 'Groceries', color: '#12a150', spent_cents: 30000, budget_cents: 40000 },
    { category_id: 'c2', name: 'Dining', color: '#d98b0b', spent_cents: 36000, budget_cents: 40000 },
    { category_id: 'c3', name: 'Rent', color: '#3b6ef6', spent_cents: 50000, budget_cents: 40000 },
    { category_id: 'c4', name: 'Health', color: '#d4344a', spent_cents: 10000, budget_cents: null },
  ],
  fun_categories: [],
}

describe('BudgetBars', () => {
  it('renders one bar per budgeted category', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getAllByRole('progressbar')).toHaveLength(3)
  })

  it('lists unbudgeted categories separately', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByTestId('unbudgeted')).toHaveTextContent('Health')
  })

  it('marks a category under 80 percent as ok', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Groceries budget usage')).toHaveAttribute('data-level', 'ok')
  })

  it('marks a category at 90 percent as warning', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Dining budget usage')).toHaveAttribute('data-level', 'warning')
  })

  it('marks a category over budget as over', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Rent budget usage')).toHaveAttribute('data-level', 'over')
  })

  it('caps the rendered bar width at 100 percent', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Rent budget usage')).toHaveAttribute('aria-valuenow', '125')
  })

  it('renders nothing when no category has a budget', () => {
    const { container } = render(
      <BudgetBars data={{ ...data, categories: [data.categories[3]] }} />,
    )
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    expect(container).toHaveTextContent('No budgets set')
  })
})
