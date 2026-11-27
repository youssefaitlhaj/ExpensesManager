import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { vi } from 'vitest'
import { LoansPage } from './LoansPage'
import type { RecurringRule, DashboardPayload } from '@/lib/types'

const rules: RecurringRule[] = [
  {
    id: 'r1',
    household_id: 'h',
    category_id: 'c1',
    label: 'Car loan',
    amount_cents: 30000,
    day_of_month: 5,
    start_month: '2026-01-01',
    start_date: '2026-01-05',
    repeat_unit: 'month',
    repeat_every: 1,
    end_month: null,
    is_active: true,
    is_loan: true,
    bank: null,
  },
]

const dashboard: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 150000,
  fixed_cents: 100000,
  variable_cents: 50000,
  fun_spent_cents: 20000,
  save_percent: 60,
  remaining_cents: 350000,
  save_cents: 210000,
  fun_cents: 140000,
  fun_budget_cents: null,
  categories: [],
  fun_categories: [],
}

const rulesState = { data: rules as RecurringRule[], isLoading: false, error: null as unknown }
const dashboardState = { data: dashboard as DashboardPayload | undefined, isLoading: false, error: null as unknown }

vi.mock('@/features/recurring/useRecurringRules', () => ({
  useRecurringRules: () => rulesState,
  useDeleteRule: () => ({ mutate: vi.fn() }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: [{ id: 'c1', name: 'Auto', color: '#3b6ef6' }], isLoading: false }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

vi.mock('@/features/savings/useSavingsBalance', () => ({
  useSavingsBalance: () => ({
    data: {
      month: '2026-07-01',
      accrued_cents: 228000,
      manual_cents: 0,
      total_cents: 278000,
      current_month_cents: 228000,
      avg_monthly_save_cents: 200000,
    },
    isLoading: false,
    error: null,
  }),
}))

vi.mock('@/features/dashboard/useMonthDashboard', () => ({
  useMonthDashboard: () => dashboardState,
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/loans?month=2026-07-01']}>
        <LoansPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('LoansPage', () => {
  it('hides the impact section when there are no loans', () => {
    rulesState.data = []
    renderPage()
    expect(screen.queryByText('Salary going to loans')).not.toBeInTheDocument()
  })

  it('shows the salary share of loan payments', () => {
    rulesState.data = rules
    renderPage()
    expect(screen.getByText('Salary going to loans')).toBeInTheDocument()
    expect(screen.getByText('6% of your salary')).toBeInTheDocument()
  })

  it('shows the fun and savings impact', () => {
    rulesState.data = rules
    renderPage()
    expect(screen.getByText('Fun budget impact')).toBeInTheDocument()
    expect(screen.getByText('Savings impact')).toBeInTheDocument()
  })

  it('shows the forecast comparison', () => {
    rulesState.data = rules
    renderPage()
    expect(screen.getByText('With these loans')).toBeInTheDocument()
    expect(screen.getByText('Without these loans')).toBeInTheDocument()
  })
})
