import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExpenseList } from './ExpenseList'
import type { ExpenseWithCategory } from '@/lib/types'

const groceries = { id: 'cat-1', name: 'Groceries', color: '#12a150' }
const rent = { id: 'cat-2', name: 'Rent', color: '#3b6ef6' }

const expenses: ExpenseWithCategory[] = [
  {
    id: 'e1', household_id: 'h', category_id: 'cat-1', amount_cents: 2500,
    occurred_on: '2026-07-20', label: 'Market', note: null, recurring_rule_id: null,
    created_at: '2026-07-20T12:00:00Z', category: groceries,
  },
  {
    id: 'e2', household_id: 'h', category_id: 'cat-1', amount_cents: 1500,
    occurred_on: '2026-07-20', label: null, note: null, recurring_rule_id: null,
    created_at: '2026-07-20T09:00:00Z', category: groceries,
  },
  {
    id: 'e3', household_id: 'h', category_id: 'cat-2', amount_cents: 80000,
    occurred_on: '2026-07-01', label: 'Rent', note: null, recurring_rule_id: 'rule-1',
    created_at: '2026-07-01T00:00:00Z', category: rent,
  },
]

const props = { currency: 'USD', locale: 'en-US', onEdit: vi.fn(), onDelete: vi.fn() }

describe('ExpenseList', () => {
  it('groups expenses by day', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getAllByRole('group')).toHaveLength(2)
  })

  it('shows a subtotal per day', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    const firstDay = screen.getAllByRole('group')[0]
    expect(within(firstDay).getByTestId('day-subtotal')).toHaveTextContent('$40.00')
  })

  it('renders every expense', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('marks recurring expenses', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getByTitle('Generated from a recurring rule')).toBeInTheDocument()
  })

  it('calls onEdit with the expense', async () => {
    const onEdit = vi.fn()
    const user = userEvent.setup()
    render(<ExpenseList expenses={expenses} {...props} onEdit={onEdit} />)

    await user.click(screen.getAllByRole('button', { name: /Edit/ })[0])
    expect(onEdit).toHaveBeenCalledWith(expenses[0])
  })

  it('calls onDelete with the expense id after confirming', async () => {
    const onDelete = vi.fn()
    const user = userEvent.setup()
    render(<ExpenseList expenses={expenses} {...props} onDelete={onDelete} />)

    await user.click(screen.getAllByRole('button', { name: /Delete/ })[0])
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledWith('e1')
  })
})
