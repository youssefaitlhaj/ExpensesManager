import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DashboardPage } from './DashboardPage'
import type { DashboardPayload } from '@/lib/types'

const empty: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 0,
  spent_cents: 0,
  fixed_cents: 0,
  variable_cents: 0,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 0,
  save_cents: 0,
  fun_cents: 0,
  fun_budget_cents: null,
  categories: [],
  fun_categories: [],
}

const populated: DashboardPayload = {
  ...empty,
  salary_cents: 500000,
  spent_cents: 120000,
  fixed_cents: 80000,
  variable_cents: 40000,
  fun_spent_cents: 15000,
  remaining_cents: 380000,
  save_cents: 228000,
  fun_cents: 152000,
  fun_budget_cents: null,
  categories: [
    { category_id: 'c1', name: 'Groceries', color: '#12a150', spent_cents: 40000, budget_cents: 50000 },
  ],
  fun_categories: [
    { category_id: 'c2', name: 'Dining', color: '#d98b0b', spent_cents: 15000, budget_cents: null },
  ],
}

const state = { data: empty as DashboardPayload | undefined, isLoading: false, error: null as unknown }

vi.mock('./useMonthDashboard', () => ({
  useMonthDashboard: () => state,
}))

vi.mock('@/features/savings/useSavingsBalance', () => ({
  useSavingsBalance: () => ({
    data: {
      month: '2026-07-01',
      accrued_cents: 228000,
      manual_cents: 50000,
      total_cents: 278000,
      current_month_cents: 228000,
    },
    isLoading: false,
    error: null,
  }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: [], isLoading: false, error: null }),
}))

vi.mock('@/features/expenses/useExpenseHistory', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/expenses/useExpenseHistory')>()),
  useExpenseHistory: () => ({
    data: [
      { id: 'x1', category_id: 'c1', amount_cents: 90000, occurred_on: '2026-06-10', label: null },
      { id: 'x2', category_id: 'c1', amount_cents: 40000, occurred_on: '2026-07-04', label: null },
      { id: 'x3', category_id: 'c2', amount_cents: 15000, occurred_on: '2026-07-09', label: null },
    ],
    isLoading: false,
    error: null,
  }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/?month=2026-07-01']}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DashboardPage', () => {
  it('prompts to set a salary when the month is empty', () => {
    state.data = empty
    state.isLoading = false
    state.error = null
    renderPage()
    expect(screen.getByText('Set your salary')).toBeInTheDocument()
  })

  it('links the empty state to settings', () => {
    state.data = empty
    renderPage()
    expect(screen.getByRole('link', { name: /Go to settings/ })).toHaveAttribute(
      'href',
      '/settings?month=2026-07-01',
    )
  })

  it('renders the summary once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByTestId('summary-salary')).toHaveTextContent('$5,000.00')
  })

  it('renders the budget bars once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByLabelText('Groceries budget usage')).toBeInTheDocument()
  })

  it('renders the savings balance once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByTestId('dash-balance-total')).toHaveTextContent('$2,780.00')
  })

  it('renders the fun spending card once there is data', () => {
    state.data = populated
    renderPage()
    // Scoped to the card: fun categories also appear in the donut's breakdown.
    const funCard = screen.getByText('Fun spending').closest('section') as HTMLElement
    expect(funCard).toBeInTheDocument()
    expect(within(funCard).getByText('Dining')).toBeInTheDocument()
  })

  it('breaks the donut down over essential and fun categories together', () => {
    state.data = populated
    renderPage()
    const donut = screen.getByText('By category').closest('section') as HTMLElement
    // 400.00 essentials + 150.00 fun, so the centre total covers both and each
    // slice's share is taken over that combined figure.
    expect(within(donut).getByText('$1,350.00')).toBeInTheDocument()
    const rows = within(donut).getAllByRole('row')
    expect(rows.map((row) => row.textContent)).toEqual([
      'Groceries30%$400.00',
      'Dining11%$150.00',
    ])
  })

  it('compares every month up to this one, fun spending included', () => {
    state.data = populated
    renderPage()
    const table = screen.getByRole('table', { name: 'Month by month' })
    expect(within(table).getAllByRole('row').map((row) => row.textContent)).toEqual([
      'June 2026$900.00',
      'July 2026$550.00',
    ])
  })

  it('shows a loading state', () => {
    state.data = undefined
    state.isLoading = true
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
  })

  it('shows an error state', () => {
    state.data = undefined
    state.isLoading = false
    state.error = new Error('boom')
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the dashboard')
  })
})
