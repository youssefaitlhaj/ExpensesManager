import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { MonthSwitcher } from './MonthSwitcher'

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <MonthSwitcher />
    </MemoryRouter>,
  )
}

describe('MonthSwitcher', () => {
  it('shows the current month label', () => {
    renderAt('/?month=2026-07-01')
    expect(screen.getByText('July 2026')).toBeInTheDocument()
  })

  it('moves to the previous month', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByText('June 2026')).toBeInTheDocument()
  })

  it('moves to the next month', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('August 2026')).toBeInTheDocument()
  })

  it('crosses the year boundary', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-12-01')
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('January 2027')).toBeInTheDocument()
  })
})
