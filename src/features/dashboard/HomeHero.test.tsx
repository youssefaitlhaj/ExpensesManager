import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HomeHero } from './HomeHero'
import type { DashboardPayload } from '@/lib/types'

const july: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 120000,
  fixed_cents: 80000,
  variable_cents: 40000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 380000,
  save_cents: 200000,
  fun_cents: 150000,
  fun_budget_cents: null,
  categories: [
    { category_id: 'c1', name: 'Rent', color: '#12a150', spent_cents: 80000, budget_cents: 100000 },
    { category_id: 'c2', name: 'Groceries', color: '#d98b0b', spent_cents: 40000, budget_cents: 60000 },
    { category_id: 'c3', name: 'Taxi', color: '#3366cc', spent_cents: 0, budget_cents: 10000 },
  ],
  fun_categories: [],
}

describe('HomeHero', () => {
  it('shows what is left and what it means per day for the days left', () => {
    render(<HomeHero data={july} today={new Date(2026, 6, 22)} />)
    expect(screen.getByText('Left to spend in July')).toBeInTheDocument()
    // 170,000 budgeted - 120,000 spent.
    expect(screen.getByTestId('home-left')).toHaveTextContent('$500.00')
    expect(screen.getByText('On track')).toBeInTheDocument()
    // 31 - 22 = 9 days left; 50,000 / 9 = 5,555 cents a day.
    expect(screen.getByText('About $56 a day for the 9 days left')).toBeInTheDocument()
  })

  it('goes negative and flags it once spending passes the budgets', () => {
    render(<HomeHero data={{ ...july, spent_cents: 200000 }} today={new Date(2026, 6, 22)} />)
    expect(screen.getByTestId('home-left')).toHaveTextContent('-$300.00')
    expect(screen.getByText('Over pace')).toBeInTheDocument()
  })

  it('flags a month spending faster than the salary covers', () => {
    render(
      <HomeHero
        data={{ ...july, spent_cents: 400000, remaining_cents: 100000, save_cents: 60000, fun_cents: 40000 }}
        today={new Date(2026, 6, 10)}
      />,
    )
    expect(screen.getByText('Over pace')).toBeInTheDocument()
  })

  it('reads a past month as closed, with what went to savings', () => {
    render(<HomeHero data={july} today={new Date(2026, 8, 5)} />)
    expect(screen.getByText('Left over in July')).toBeInTheDocument()
    expect(screen.getByText('Month closed')).toBeInTheDocument()
    expect(screen.getByText('$2,000 went to savings')).toBeInTheDocument()
  })
})
