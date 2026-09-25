import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { DatePicker, MonthPicker } from './DatePicker'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 25))
})
afterEach(() => vi.useRealTimers())

function Dates({ initial = '2026-09-10', optional = false }: { initial?: string; optional?: boolean }) {
  const [value, setValue] = useState(initial)
  return <DatePicker label="Date" value={value} onChange={setValue} optional={optional} />
}

function Months({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <MonthPicker label="End month" value={value} onChange={setValue} optional />
}

const field = () => screen.getByLabelText('Date')
const title = () => screen.getByRole('button', { name: 'Choose month and year' })

describe('DatePicker', () => {
  it('shows the chosen date and opens on its month', async () => {
    const user = userEvent.setup()
    render(<Dates />)
    expect(field()).toHaveTextContent('Sep 10, 2026')

    await user.click(field())
    expect(title()).toHaveTextContent('September 2026')
    expect(screen.getByRole('button', { name: 'Thursday, September 10, 2026' })).toHaveFocus()
  })

  it('picks a day and closes', async () => {
    const user = userEvent.setup()
    render(<Dates />)
    await user.click(field())
    await user.click(screen.getByRole('button', { name: 'Tuesday, September 22, 2026' }))

    expect(field()).toHaveAttribute('data-value', '2026-09-22')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('steps months with the arrows', async () => {
    const user = userEvent.setup()
    render(<Dates />)
    await user.click(field())
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(title()).toHaveTextContent('October 2026')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(title()).toHaveTextContent('August 2026')
  })

  it('jumps to another year through the month and year grids', async () => {
    const user = userEvent.setup()
    render(<Dates />)
    await user.click(field())
    await user.click(title())
    await user.click(screen.getByRole('button', { name: 'Choose year' }))
    await user.click(screen.getByRole('button', { name: 'Earlier years' }))
    await user.click(screen.getByRole('button', { name: '2010' }))
    await user.click(screen.getByRole('button', { name: 'March 2010' }))
    expect(title()).toHaveTextContent('March 2010')

    await user.click(screen.getByRole('button', { name: 'Monday, March 15, 2010' }))
    expect(field()).toHaveAttribute('data-value', '2010-03-15')
  })

  it('moves by keyboard across month boundaries', async () => {
    const user = userEvent.setup()
    render(<Dates initial="2026-09-30" />)
    await user.click(field())
    await user.keyboard('{ArrowRight}')
    expect(title()).toHaveTextContent('October 2026')
    await user.keyboard('{PageDown}{Enter}')
    expect(field()).toHaveAttribute('data-value', '2026-11-01')
  })

  it('jumps to today', async () => {
    const user = userEvent.setup()
    render(<Dates initial="2020-01-01" />)
    await user.click(field())
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(field()).toHaveAttribute('data-value', '2026-09-25')
  })

  it('closes on Escape without changing anything', async () => {
    const user = userEvent.setup()
    render(<Dates />)
    await user.click(field())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(field()).toHaveAttribute('data-value', '2026-09-10')
    expect(field()).toHaveFocus()
  })

  it('offers Clear only when the date is optional', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Dates />)
    await user.click(field())
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
    unmount()

    render(<Dates optional />)
    await user.click(field())
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(field()).toHaveAttribute('data-value', '')
    expect(field()).toHaveTextContent('Pick a date')
  })
})

describe('MonthPicker', () => {
  it('picks a month, including in another year', async () => {
    const user = userEvent.setup()
    render(<Months />)
    const month = screen.getByLabelText('End month')
    expect(month).toHaveTextContent('Pick a month')

    await user.click(month)
    await user.click(screen.getByRole('button', { name: 'Next year' }))
    await user.click(screen.getByRole('button', { name: 'June 2027' }))
    expect(month).toHaveAttribute('data-value', '2027-06-01')
    expect(month).toHaveTextContent('June 2027')
  })

  it('clears an optional month', async () => {
    const user = userEvent.setup()
    render(<Months initial="2026-12-01" />)
    await user.click(screen.getByLabelText('End month'))
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByLabelText('End month')).toHaveAttribute('data-value', '')
  })
})
