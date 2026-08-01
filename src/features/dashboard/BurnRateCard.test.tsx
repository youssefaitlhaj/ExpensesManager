import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BurnRateCard } from './BurnRateCard'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 1000000,
  spent_cents: 100000,
  fixed_cents: 0,
  variable_cents: 100000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 900000,
  save_cents: 540000,
  fun_cents: 360000,
  fun_budget_cents: null,
  categories: [],
  fun_categories: [],
}

describe('BurnRateCard — current month', () => {
  const today = new Date(2026, 6, 10)

  it('shows the daily burn', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('daily-burn')).toHaveTextContent('$100.00')
  })

  it('spreads the fun bucket over the days left', () => {
    render(<BurnRateCard data={data} today={today} />)
    // fun 3600.00 over 21 remaining days
    expect(screen.getByTestId('safe-per-day')).toHaveTextContent('$171.42')
  })

  it('shows the projected month total', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('projected')).toHaveTextContent('$3,100.00')
  })

  it('shows days remaining', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('days-remaining')).toHaveTextContent('21')
  })

  it('warns when the projection runs past the salary', () => {
    render(
      <BurnRateCard
        data={{ ...data, spent_cents: 400000, remaining_cents: 600000, save_cents: 360000, fun_cents: 240000 }}
        today={today}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('over budget')
  })

  it('does not warn when on pace', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('BurnRateCard — past month', () => {
  it('shows final figures without a safe-per-day', () => {
    render(<BurnRateCard data={{ ...data, month: '2026-06-01' }} today={new Date(2026, 6, 10)} />)
    expect(screen.queryByTestId('safe-per-day')).not.toBeInTheDocument()
    expect(screen.getByTestId('daily-burn')).toBeInTheDocument()
  })
})
