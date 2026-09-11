import { describe, it, expect } from 'vitest'
import { render, screen, within, waitForElementToBeRemoved } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from './AppShell'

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

describe('AppShell mobile sections menu', () => {
  it('starts closed, showing only the toggle button', () => {
    renderAt('/?month=2026-07-01')
    expect(screen.getByRole('button', { name: 'Open sections menu' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
  })

  it('opens to show all nine sections', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))

    const menu = screen.getByRole('navigation', { name: 'Sections' })
    for (const label of [
      'Dashboard',
      'Expenses',
      'Budgets',
      'Savings',
      'Recurring',
      'Loans',
      'Forecast',
      'Categories',
      'Settings',
    ]) {
      expect(within(menu).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('closes after choosing a section', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    const menu = screen.getByRole('navigation', { name: 'Sections' })
    await user.click(within(menu).getByRole('link', { name: 'Categories' }))

    // The menu now animates out, so it lingers in the tree for the length of
    // the exit keyframe before unmounting.
    await waitForElementToBeRemoved(() => screen.queryByRole('navigation', { name: 'Sections' }))
    expect(screen.getByRole('button', { name: 'Open sections menu' })).toBeInTheDocument()
  })

  it('closes on overlay click without navigating', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    await user.click(document.querySelector('[aria-hidden="true"].bg-black\\/40')!)

    await waitForElementToBeRemoved(() => screen.queryByRole('navigation', { name: 'Sections' }))
    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    await user.keyboard('{Escape}')

    await waitForElementToBeRemoved(() => screen.queryByRole('navigation', { name: 'Sections' }))
  })

  it('carries the current month into a month-scoped section link', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    const menu = screen.getByRole('navigation', { name: 'Sections' })

    expect(within(menu).getByRole('link', { name: 'Expenses' })).toHaveAttribute(
      'href',
      '/expenses?month=2026-07-01',
    )
    expect(within(menu).getByRole('link', { name: 'Categories' })).toHaveAttribute('href', '/categories')
  })
})
