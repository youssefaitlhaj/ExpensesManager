import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { RecurringRule } from '@/lib/types'
import { pickOption } from '@/test/pickOption'
import { RecurringPage } from './RecurringPage'

const subs = { id: 'cat-subs', name: 'Subscriptions', color: '#12a150' }
const housing = { id: 'cat-housing', name: 'Housing', color: '#3b6ef6' }

const rule = (id: string, label: string, category_id: string, amount_cents: number, bank: string | null): RecurringRule => ({
  id, household_id: 'h', category_id, label, amount_cents, bank,
  day_of_month: 1, start_month: '2026-01-01', end_month: null, repeat_unit: 'month', repeat_every: 1,
  start_date: '2026-01-01', is_active: true, is_loan: false,
})

const rules = [
  rule('r1', 'Spotify', 'cat-subs', 1000, 'BNP'),
  rule('r2', 'Netflix', 'cat-subs', 1500, 'Revolut'),
  rule('r3', 'Rent', 'cat-housing', 90000, 'BNP'),
  rule('r4', 'Gym', 'cat-subs', 3000, null),
]

vi.mock('./useRecurringRules', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useRecurringRules')>()),
  useRecurringRules: () => ({ data: rules, isLoading: false, error: null }),
  useDeleteRule: () => ({ mutate: vi.fn() }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({ data: [subs, housing], isLoading: false }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({ data: { household_id: 'h', currency: 'USD', locale: 'en-US' }, isLoading: false }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/recurring']}>
        <RecurringPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** Rule labels in the order the list shows them. */
const shownLabels = () =>
  screen.getAllByRole('listitem').flatMap((li) => {
    const label = li.querySelector('p.truncate')?.firstChild?.textContent
    return label ? [label] : []
  })

describe('RecurringPage', () => {
  it('lists rules A–Z by default', () => {
    renderPage()
    expect(shownLabels()).toEqual(['Gym', 'Netflix', 'Rent', 'Spotify'])
    expect(screen.getByTestId('recurring-total')).toHaveTextContent('$955.00')
  })

  it('searches by name, and the total follows', async () => {
    renderPage()
    await userEvent.type(screen.getByLabelText('Search recurring expenses'), 'net')
    expect(shownLabels()).toEqual(['Netflix'])
    expect(screen.getByTestId('recurring-total')).toHaveTextContent('$15.00')
  })

  it('filters by bank', async () => {
    renderPage()
    await pickOption(userEvent, 'Filter by bank', 'BNP')
    expect(shownLabels()).toEqual(['Rent', 'Spotify'])
    expect(screen.getByTestId('recurring-total')).toHaveTextContent('$910.00')
  })

  it('shows the total for each bank when filtered by category', async () => {
    renderPage()
    expect(screen.queryByTestId('recurring-bank-totals')).not.toBeInTheDocument()
    await pickOption(userEvent, 'Filter by category', 'Subscriptions')
    const rows = within(screen.getByTestId('recurring-bank-totals')).getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['BNP$10.00', 'Revolut$15.00', 'No bank$30.00'])
    expect(screen.getByTestId('recurring-total')).toHaveTextContent('$55.00')
  })

  it('groups by bank with a subtotal per bank', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Bank' }))
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['BNP$910.00 / month', 'Revolut$15.00 / month', 'No bank$30.00 / month'])
    expect(shownLabels()).toEqual(['Rent', 'Spotify', 'Netflix', 'Gym'])
  })

  it('groups by category', async () => {
    renderPage()
    await userEvent.click(screen.getByRole('button', { name: 'Category' }))
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Housing$900.00 / month', 'Subscriptions$55.00 / month'])
    expect(shownLabels()).toEqual(['Rent', 'Gym', 'Netflix', 'Spotify'])
  })
})
