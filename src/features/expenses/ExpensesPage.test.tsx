import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ExpensesPage } from './ExpensesPage'
import type { ExpenseWithCategory } from '@/lib/types'

const groceries = { id: 'cat-groceries', name: 'Groceries', color: '#12a150' }
const rent = { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' }

const expenses: ExpenseWithCategory[] = [
  {
    id: 'e1', household_id: 'h', category_id: 'cat-groceries', amount_cents: 2500,
    occurred_on: '2026-07-20', label: 'Coffee beans', note: 'Ground fine for the moka pot', recurring_rule_id: null,
    created_at: '2026-07-20T12:00:00Z', category: groceries,
  },
  {
    id: 'e2', household_id: 'h', category_id: 'cat-rent', amount_cents: 1500,
    occurred_on: '2026-07-20', label: 'Coffee table', note: null, recurring_rule_id: null,
    created_at: '2026-07-20T09:00:00Z', category: rent,
  },
  {
    id: 'e3', household_id: 'h', category_id: 'cat-groceries', amount_cents: 4000,
    occurred_on: '2026-07-01', label: 'coffee filters', note: null, recurring_rule_id: null,
    created_at: '2026-07-01T00:00:00Z', category: groceries,
  },
  {
    id: 'e4', household_id: 'h', category_id: 'cat-groceries', amount_cents: 9900,
    occurred_on: '2026-07-01', label: null, note: null, recurring_rule_id: null,
    created_at: '2026-07-01T00:00:00Z', category: groceries,
  },
]

vi.mock('./useExpenses', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useExpenses')>()),
  useExpenses: () => ({ data: expenses, isLoading: false, error: null }),
  useDeleteExpense: () => ({ mutate: vi.fn() }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: [groceries, rent], isLoading: false }),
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
      <MemoryRouter initialEntries={['/expenses?month=2026-07-01']}>
        <ExpensesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const search = () => screen.getByLabelText('Search labels')

beforeEach(() => vi.clearAllMocks())

describe('ExpensesPage search', () => {
  it('filters expenses by label text', async () => {
    renderPage()
    await userEvent.type(search(), 'coffee t')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Coffee table')).toBeInTheDocument()
  })

  it('matches labels regardless of case', async () => {
    renderPage()
    await userEvent.type(search(), 'COFFEE')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('ignores the description, matching the label alone', async () => {
    renderPage()
    await userEvent.type(search(), 'ground fine')
    expect(screen.getByText('No matching expenses')).toBeInTheDocument()
  })

  it('combines the label search with the selected category', async () => {
    renderPage()
    await userEvent.type(search(), 'coffee')
    await userEvent.selectOptions(screen.getByLabelText('Filter by category'), 'cat-groceries')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByText('Coffee table')).not.toBeInTheDocument()
  })

  it('keeps the day grouping and per-day subtotals for the matches', async () => {
    renderPage()
    await userEvent.type(search(), 'coffee')
    const days = screen.getAllByRole('group')
    expect(days).toHaveLength(2)
    expect(within(days[0]).getByTestId('day-subtotal')).toHaveTextContent('$40.00')
    expect(within(days[1]).getByTestId('day-subtotal')).toHaveTextContent('$40.00')
  })

  it('totals only the matching expenses in the header', async () => {
    renderPage()
    await userEvent.type(search(), 'coffee')
    // Stated twice: the page header's subtitle and the donut's centre.
    expect(screen.getAllByText('$80.00')).toHaveLength(2)
  })

  it('switches the donut to a label breakdown for the selected category', async () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'By category' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Filter by category'), 'cat-groceries')
    expect(screen.getByRole('heading', { name: 'By label' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Coffee beans' })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Coffee table' })).not.toBeInTheDocument()
  })

  it('charts only what the search leaves in the list', async () => {
    renderPage()
    await userEvent.type(search(), 'coffee')
    await userEvent.selectOptions(screen.getByLabelText('Filter by category'), 'cat-groceries')
    // $99.00 has no description, so the search drops it from both list and chart.
    expect(screen.queryByRole('cell', { name: 'Unlabelled' })).not.toBeInTheDocument()
    expect(screen.getAllByText('$65.00')).toHaveLength(2)
  })

  it('tells the user when nothing matches', async () => {
    renderPage()
    await userEvent.type(search(), 'zzz')
    expect(screen.getByText('No matching expenses')).toBeInTheDocument()
  })
})
