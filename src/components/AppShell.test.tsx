import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from './AppShell'

vi.mock('@/features/expenses/ExpenseForm', () => ({
  ExpenseForm: ({ defaultDate }: { defaultDate: string }) => <p>expense form for {defaultDate}</p>,
}))

function renderAt(entry: string) {
  // The shell reads the mutation queue to report what is waiting to sync.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="*"
            element={
              <AppShell>
                <div>page content</div>
              </AppShell>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

// Both navs are in the DOM; CSS shows one per screen size.
const tabBar = () => screen.getAllByRole('navigation', { name: 'Sections' }).find((n) => n.tagName === 'NAV')!
const sidebar = () => screen.getAllByRole('complementary', { name: 'Sections' })[0]

describe('AppShell', () => {
  it('has a phone tab bar: Home, Expenses, add, Budgets, More', () => {
    renderAt('/?month=2026-07-01')
    const bar = within(tabBar())
    expect(bar.getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Expenses', 'Budgets', 'More'])
    expect(bar.getByRole('button', { name: 'Add expense' })).toBeInTheDocument()
  })

  it('keeps the month on month-scoped tabs', () => {
    renderAt('/?month=2026-07-01')
    expect(within(tabBar()).getByRole('link', { name: 'Expenses' })).toHaveAttribute('href', '/expenses?month=2026-07-01')
    expect(within(tabBar()).getByRole('link', { name: 'More' })).toHaveAttribute('href', '/more')
  })

  it('marks More active on a section listed under it', () => {
    renderAt('/recurring')
    expect(within(tabBar()).getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page')
  })

  it('groups every section in the desktop sidebar', () => {
    renderAt('/?month=2026-07-01')
    const names = within(sidebar()).getAllByRole('link').map((l) => l.textContent)
    expect(names).toEqual([
      'Expenger',
      'Home',
      'Expenses',
      'Budgets',
      'Recurring',
      'Savings',
      'Projects',
      'Forecast',
      'Lent & borrowed',
      'Settings',
    ])
  })

  it('opens the add-expense sheet from the tab bar, dated in the viewed month', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')
    await user.click(within(tabBar()).getByRole('button', { name: 'Add expense' }))
    expect(screen.getByRole('dialog', { name: 'Add expense' })).toBeInTheDocument()
    expect(screen.getByText('expense form for 2026-07-01')).toBeInTheDocument()
  })
})
