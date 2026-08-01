import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BudgetsPage } from './BudgetsPage'

const setBudget = vi.fn()
const copyBudgets = vi.fn()
const setFunBudget = vi.fn()
let funBudgetResult: { data: number | null; isLoading: boolean }

vi.mock('./useBudgets', () => ({
  useBudgets: () => ({
    data: [
      { id: 'b1', household_id: 'h', category_id: 'cat-groceries', month: '2026-07-01', amount_cents: 40000 },
    ],
    isLoading: false,
  }),
  useSetBudget: () => ({ mutateAsync: setBudget, isPending: false }),
  useCopyBudgets: () => ({ mutateAsync: copyBudgets, isPending: false }),
}))

vi.mock('./useFunBudget', () => ({
  useFunBudget: () => funBudgetResult,
  useSetFunBudget: () => ({ mutateAsync: setFunBudget, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [
      { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' },
      { id: 'cat-dining', name: 'Dining', color: '#d98b0b', is_fun: true },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/budgets?month=2026-07-01']}>
        <BudgetsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  setBudget.mockResolvedValue(undefined)
  copyBudgets.mockResolvedValue(1)
  setFunBudget.mockResolvedValue(undefined)
  funBudgetResult = { data: null, isLoading: false }
})

describe('BudgetsPage', () => {
  it('lists every live category, excluding fun-flagged ones', () => {
    renderPage()
    expect(screen.getByLabelText('Groceries budget')).toBeInTheDocument()
    expect(screen.getByLabelText('Rent budget')).toBeInTheDocument()
    expect(screen.queryByLabelText('Dining budget')).not.toBeInTheDocument()
  })

  it('prefills the existing budget in major units', () => {
    renderPage()
    expect(screen.getByLabelText('Groceries budget')).toHaveValue('400.00')
  })

  it('leaves an unbudgeted category blank', () => {
    renderPage()
    expect(screen.getByLabelText('Rent budget')).toHaveValue('')
  })

  it('saves a budget as integer cents', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Rent budget')
    await user.type(field, '850')
    await user.tab()

    expect(setBudget).toHaveBeenCalledWith({
      month: '2026-07-01',
      categoryId: 'cat-rent',
      amountCents: 85000,
    })
  })

  it('clearing a budget removes it', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Groceries budget')
    await user.clear(field)
    await user.tab()

    expect(setBudget).toHaveBeenCalledWith({
      month: '2026-07-01',
      categoryId: 'cat-groceries',
      amountCents: 0,
    })
  })

  it('copies budgets from the previous month', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: /Copy from June 2026/ }))

    expect(copyBudgets).toHaveBeenCalledWith({ from: '2026-06-01', to: '2026-07-01' })
  })

  it('shows the total budgeted', () => {
    renderPage()
    expect(screen.getByTestId('budget-total')).toHaveTextContent('$400.00')
  })

  it('leaves the fun budget blank when no override is set', () => {
    renderPage()
    expect(screen.getByLabelText('Amount')).toHaveValue('')
  })

  it('prefills an existing fun budget override in major units', () => {
    funBudgetResult = { data: 50000, isLoading: false }
    renderPage()
    expect(screen.getByLabelText('Amount')).toHaveValue('500.00')
  })

  it('saves a fun budget override as integer cents', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Amount')
    await user.type(field, '500')
    await user.tab()

    expect(setFunBudget).toHaveBeenCalledWith({ month: '2026-07-01', amountCents: 50000 })
  })

  it('clearing the fun budget removes the override', async () => {
    funBudgetResult = { data: 50000, isLoading: false }
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Amount')
    await user.clear(field)
    await user.tab()

    expect(setFunBudget).toHaveBeenCalledWith({ month: '2026-07-01', amountCents: 0 })
  })
})
