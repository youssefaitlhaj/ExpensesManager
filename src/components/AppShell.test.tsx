import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { AppShell } from './AppShell'

function renderAt(entry: string) {
  return render(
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
    </MemoryRouter>,
  )
}

describe('AppShell mobile sections menu', () => {
  it('starts closed, showing only the toggle button', () => {
    renderAt('/?month=2026-07-01')
    expect(screen.getByRole('button', { name: 'Open sections menu' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
  })

  it('opens to show all seven sections', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))

    const menu = screen.getByRole('navigation', { name: 'Sections' })
    for (const label of ['Dashboard', 'Expenses', 'Budgets', 'Savings', 'Recurring', 'Categories', 'Settings']) {
      expect(within(menu).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('closes after choosing a section', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    const menu = screen.getByRole('navigation', { name: 'Sections' })
    await user.click(within(menu).getByRole('link', { name: 'Categories' }))

    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open sections menu' })).toBeInTheDocument()
  })

  it('closes on overlay click without navigating', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    await user.click(document.querySelector('[aria-hidden="true"].bg-black\\/40')!)

    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('navigation', { name: 'Sections' })).not.toBeInTheDocument()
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
