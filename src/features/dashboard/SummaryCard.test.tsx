import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SummaryCard } from './SummaryCard'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 200000,
  fixed_cents: 150000,
  variable_cents: 50000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 300000,
  save_cents: 180000,
  fun_cents: 120000,
  fun_budget_cents: null,
  categories: [],
  fun_categories: [],
}

describe('SummaryCard', () => {
  it('shows salary, spent, and remaining', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-salary')).toHaveTextContent('$5,000.00')
    expect(screen.getByTestId('summary-spent')).toHaveTextContent('$2,000.00')
    expect(screen.getByTestId('summary-remaining')).toHaveTextContent('$3,000.00')
  })

  it('shows the monthly saving bucket', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-save')).toHaveTextContent('$1,800.00')
  })

  it('shows the monthly fun bucket', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-fun')).toHaveTextContent('$1,200.00')
  })

  it('labels the buckets with their percentages', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByText('Monthly Saving (60%)')).toBeInTheDocument()
    expect(screen.getByText('Monthly Fun (40%)')).toBeInTheDocument()
  })

  it('shows negative remaining when overspent', () => {
    render(
      <SummaryCard
        data={{ ...data, spent_cents: 600000, remaining_cents: -100000, save_cents: 0, fun_cents: 0 }}
      />,
    )
    expect(screen.getByTestId('summary-remaining')).toHaveTextContent('-$1,000.00')
  })

  it('zeroes both buckets when overspent', () => {
    render(
      <SummaryCard
        data={{ ...data, spent_cents: 600000, remaining_cents: -100000, save_cents: 0, fun_cents: 0 }}
      />,
    )
    expect(screen.getByTestId('summary-save')).toHaveTextContent('$0.00')
    expect(screen.getByTestId('summary-fun')).toHaveTextContent('$0.00')
  })

  it('splits fixed and variable spend', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-fixed')).toHaveTextContent('$1,500.00')
    expect(screen.getByTestId('summary-variable')).toHaveTextContent('$500.00')
  })

  it('renders the split as a proportional bar', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByRole('img', { name: /60% saving, 40% fun/ })).toBeInTheDocument()
  })
})
