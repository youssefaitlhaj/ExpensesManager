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
  categories: [],
  fun_categories: [],
}

describe('HomeHero', () => {
  it('shows what is left and what it means per day for the days left', () => {
    render(<HomeHero data={july} today={new Date(2026, 6, 22)} />)
    expect(screen.getByText('Left to spend in July')).toBeInTheDocument()
    expect(screen.getByTestId('home-left')).toHaveTextContent('$1,500.00')
    expect(screen.getByText('On track')).toBeInTheDocument()
    // 31 - 22 = 9 days left; 150,000 / 9 = 16,666 cents a day.
    expect(screen.getByText('About $167 a day for the 9 days left')).toBeInTheDocument()
  })

  it('shows budgeted essentials not yet spent as still to come', () => {
    render(<HomeHero data={july} today={new Date(2026, 6, 22)} />)
    // 380,000 remaining - 200,000 saved - 150,000 left = 30,000 committed.
    expect(screen.getByTestId('home-seg-committed')).toHaveTextContent('$300.00')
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
