import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectExpenseList } from './ProjectExpenseList'
import type { ProjectExpense } from '@/lib/types'

const expense = (over: Partial<ProjectExpense>): ProjectExpense => ({
  id: 'pe1',
  household_id: 'h',
  project_id: 'p1',
  label: 'Registration',
  amount_cents: 120000,
  occurred_on: '2026-08-03',
  note: null,
  created_at: '2026-08-03T00:00:00Z',
  ...over,
})

const expenses = [
  expense({ id: 'pe2', label: 'Theory exam', amount_cents: 30000, occurred_on: '2026-08-12' }),
  expense({ id: 'pe1', label: 'Registration', note: 'Paid in cash' }),
]

function renderList(props: Partial<Parameters<typeof ProjectExpenseList>[0]> = {}) {
  return render(
    <ProjectExpenseList
      expenses={expenses}
      currency="USD"
      locale="en-US"
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      {...props}
    />,
  )
}

describe('ProjectExpenseList', () => {
  it('renders each expense with its label, date, and amount', () => {
    renderList()

    expect(screen.getByText('Theory exam')).toBeInTheDocument()
    expect(screen.getByText('$300.00')).toBeInTheDocument()
    expect(screen.getByText('Aug 12, 2026')).toBeInTheDocument()
    expect(screen.getByText('$1,200.00')).toBeInTheDocument()
  })

  it('keeps the order it was given, newest first', () => {
    renderList()

    const labels = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(labels[0]).toContain('Theory exam')
    expect(labels[1]).toContain('Registration')
  })

  it('shows a note beside the date when there is one', () => {
    renderList()
    expect(screen.getByText('Aug 3, 2026 — Paid in cash')).toBeInTheDocument()
  })

  it('edits through the row action', async () => {
    const onEdit = vi.fn()
    const user = userEvent.setup()
    renderList({ onEdit })

    await user.click(screen.getByLabelText('Edit Theory exam'))

    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'pe2' }))
  })

  it('confirms before deleting', async () => {
    const onDelete = vi.fn()
    const user = userEvent.setup()
    renderList({ onDelete })

    await user.click(screen.getByLabelText('Delete Theory exam'))
    expect(onDelete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalledWith('pe2')
  })
})
