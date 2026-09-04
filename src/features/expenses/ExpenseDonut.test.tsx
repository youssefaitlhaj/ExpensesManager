import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { ExpenseDonut } from './ExpenseDonut'
import type { ExpenseWithCategory } from '@/lib/types'

const groceries = { id: 'cat-groceries', name: 'Groceries', color: '#12a150' }
const rent = { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' }

function expense(over: Partial<ExpenseWithCategory>): ExpenseWithCategory {
  return {
    id: Math.random().toString(36).slice(2),
    household_id: 'h',
    category_id: groceries.id,
    amount_cents: 1000,
    occurred_on: '2026-07-20',
    label: null,
    note: null,
    recurring_rule_id: null,
    created_at: '2026-07-20T12:00:00Z',
    category: groceries,
    ...over,
  }
}

const props = { currency: 'USD', locale: 'en-US' }

function rows() {
  return screen.getAllByRole('row').map((row) =>
    within(row).getAllByRole('cell').map((cell) => cell.textContent?.trim()),
  )
}

describe('ExpenseDonut', () => {
  it('breaks a selected category down by label', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId={groceries.id}
        expenses={[
          expense({ label: 'Coffee', amount_cents: 3000 }),
          expense({ label: 'Coffee', amount_cents: 1000 }),
          expense({ label: 'Bread', amount_cents: 1000 }),
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'By label' })).toBeInTheDocument()
    expect(rows()).toEqual([
      ['Coffee', '80%', '$40.00'],
      ['Bread', '20%', '$10.00'],
    ])
  })

  it('groups labels case-insensitively, keeping the first spelling', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId={groceries.id}
        expenses={[expense({ label: 'Coffee' }), expense({ label: ' COFFEE ' })]}
      />,
    )
    expect(rows()).toEqual([['Coffee', '100%', '$20.00']])
  })

  it('falls back to the description when an expense has no label', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId={groceries.id}
        expenses={[
          expense({ label: null, note: 'Paid the plumber', amount_cents: 1000 }),
          expense({ label: 'Coffee', note: 'The good beans', amount_cents: 1000 }),
        ]}
      />,
    )
    expect(screen.getByRole('cell', { name: 'Paid the plumber' })).toBeInTheDocument()
    // The label wins over the description when both are set.
    expect(screen.getByRole('cell', { name: 'Coffee' })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'The good beans' })).not.toBeInTheDocument()
  })

  it('buckets expenses with neither label nor description', () => {
    render(
      <ExpenseDonut {...props} categoryId={groceries.id} expenses={[expense({})]} />,
    )
    expect(screen.getByText('Unlabelled')).toBeInTheDocument()
  })

  it('breaks down by category when no category is selected', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId=""
        expenses={[
          expense({ label: 'Coffee', amount_cents: 1000 }),
          expense({ category_id: rent.id, category: rent, label: 'July', amount_cents: 3000 }),
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'By category' })).toBeInTheDocument()
    expect(rows()).toEqual([
      ['Rent', '75%', '$30.00'],
      ['Groceries', '25%', '$10.00'],
    ])
  })

  it('shows the charted total in the middle', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId={groceries.id}
        expenses={[expense({ label: 'Coffee', amount_cents: 1500 })]}
      />,
    )
    // Once in the donut's hole, once in the table row.
    expect(screen.getAllByText('$15.00')).toHaveLength(2)
  })

  it('collapses everything past the eighth slice into Other', () => {
    render(
      <ExpenseDonut
        {...props}
        categoryId={groceries.id}
        expenses={Array.from({ length: 12 }, (_, i) =>
          expense({ label: `Item ${i}`, amount_cents: (12 - i) * 100 }),
        )}
      />,
    )
    const table = rows()
    expect(table).toHaveLength(8)
    // Ranks 8-12 (500+400+300+200+100 cents) fold into the last row.
    expect(table[7]).toEqual(['Other', '19%', '$15.00'])
  })

  it('renders nothing without expenses', () => {
    const { container } = render(<ExpenseDonut {...props} categoryId="" expenses={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
