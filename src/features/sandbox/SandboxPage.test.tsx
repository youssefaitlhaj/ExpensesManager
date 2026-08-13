import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SandboxPage } from './SandboxPage'
import type { Category, Budget } from '@/lib/types'

const categories: Category[] = [
  { id: 'c1', household_id: 'h', name: 'Groceries', color: '#3b6ef6', icon: null, archived_at: null, is_fun: false },
  { id: 'c2', household_id: 'h', name: 'Rent', color: '#3b6ef6', icon: null, archived_at: null, is_fun: false },
  { id: 'c3', household_id: 'h', name: 'Dining', color: '#3b6ef6', icon: null, archived_at: null, is_fun: true },
]

const budgets: Budget[] = [
  { id: 'b1', household_id: 'h', category_id: 'c1', month: '2026-08-01', amount_cents: 40000 },
  { id: 'b2', household_id: 'h', category_id: 'c2', month: '2026-08-01', amount_cents: 150000 },
  { id: 'b3', household_id: 'h', category_id: 'c3', month: '2026-08-01', amount_cents: 20000 },
]

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSalary', () => ({
  useSalary: () => ({
    data: { amountCents: 500000, isInherited: false, sourceMonth: '2026-08-01' },
    isLoading: false,
  }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: categories, isLoading: false }),
}))

vi.mock('@/features/budgets/useBudgets', () => ({
  useBudgets: () => ({ data: budgets, isLoading: false, error: null }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/sandbox']}>
        <SandboxPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('SandboxPage', () => {
  it('shows an empty state with no items', () => {
    renderPage()
    expect(screen.getByText('No expenses yet')).toBeInTheDocument()
  })

  it('adds an item and updates the summary', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText('Label'), 'Gym')
    await user.type(screen.getByLabelText('Amount'), '50')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByText('Gym')).toBeInTheDocument()
    // Expenses = $50.00, remaining = $4,950.00, save 60% = $2,970.00
    expect(screen.getByTestId('sandbox-expenses')).toHaveTextContent('$50.00')
    expect(screen.getByTestId('sandbox-remaining')).toHaveTextContent('$4,950.00')
    expect(screen.getByTestId('sandbox-save')).toHaveTextContent('$2,970.00')
  })

  it('rejects an empty label', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText('Amount'), '50')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByText('Enter a label')).toBeInTheDocument()
    expect(screen.getByText('No expenses yet')).toBeInTheDocument()
  })

  it('removes an item', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText('Label'), 'Gym')
    await user.type(screen.getByLabelText('Amount'), '50')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('Gym')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remove Gym' }))
    expect(screen.queryByText('Gym')).not.toBeInTheDocument()
    expect(screen.getByText('No expenses yet')).toBeInTheDocument()
  })

  it('copies budgeted non-fun categories, appending to existing items', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.type(screen.getByLabelText('Label'), 'Gym')
    await user.type(screen.getByLabelText('Amount'), '50')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    await user.click(screen.getAllByRole('button', { name: "Copy this month's budget" })[0])

    expect(screen.getByText('Gym')).toBeInTheDocument()
    expect(screen.getByText('Groceries')).toBeInTheDocument()
    expect(screen.getByText('Rent')).toBeInTheDocument()
    expect(screen.queryByText('Dining')).not.toBeInTheDocument()
  })

  it('recalculates the savings amount when the save percent is edited', async () => {
    const user = userEvent.setup()
    renderPage()

    const percentInput = screen.getByLabelText('Save %')
    await user.clear(percentInput)
    await user.type(percentInput, '20')

    // 20% of $5,000 remaining (no expenses) = $1,000.00
    expect(screen.getByTestId('sandbox-save')).toHaveTextContent('$1,000.00')
    expect(screen.getByLabelText('Savings amount')).toHaveValue('1000.00')
  })

  it('recalculates the save percent when the savings amount is edited directly', async () => {
    const user = userEvent.setup()
    renderPage()

    const amountInput = screen.getByLabelText('Savings amount')
    await user.clear(amountInput)
    await user.type(amountInput, '2000')

    // $2,000 of $5,000 remaining = 40%
    expect(screen.getByTestId('sandbox-save')).toHaveTextContent('$2,000.00')
    expect(screen.getByLabelText('Save %')).toHaveValue(40)
  })

  it('recalculates remaining and savings when the salary is edited', async () => {
    const user = userEvent.setup()
    renderPage()

    const salaryInput = screen.getByLabelText('Salary')
    await user.clear(salaryInput)
    await user.type(salaryInput, '2000')

    // Remaining = $2,000 (no expenses); save is still 60% of remaining = $1,200
    expect(screen.getByTestId('sandbox-salary')).toHaveTextContent('$2,000.00')
    expect(screen.getByTestId('sandbox-remaining')).toHaveTextContent('$2,000.00')
    expect(screen.getByTestId('sandbox-save')).toHaveTextContent('$1,200.00')
  })

  it('updates the after-X-months totals when the slider changes', async () => {
    renderPage()

    // Default 12 months, no expenses: save = 60% of $5,000 = $3,000/mo -> $36,000
    expect(screen.getByTestId('sandbox-save-after')).toHaveTextContent('$36,000.00')

    const slider = screen.getByLabelText('Months ahead')
    fireEvent.change(slider, { target: { value: '1' } })

    expect(screen.getByTestId('sandbox-save-after')).toHaveTextContent('$3,000.00')
  })
})
