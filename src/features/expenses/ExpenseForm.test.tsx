import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitForElementToBeRemoved, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ExpenseForm } from './ExpenseForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useExpenses', () => ({
  useCreateExpense: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateExpense: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [
      { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof ExpenseForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ExpenseForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('ExpenseForm', () => {
  it('defaults the date to the supplied default', () => {
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })
    expect(screen.getByLabelText('Date')).toHaveAttribute('data-value', '2026-07-26')
  })

  it('creates an expense with cents, category, and date', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone })

    await user.type(screen.getByLabelText('Amount'), '24.99')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-groceries')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: 2499,
      category_id: 'cat-groceries',
      occurred_on: '2026-07-26',
      label: null,
      note: null,
    })
    expect(onDone).toHaveBeenCalled()
  })

  it('stores a trimmed label and description when entered', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '10')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.type(screen.getByLabelText('Label (optional)'), '  weekly shop  ')
    await user.type(screen.getByLabelText('Description (optional)'), '  the big one  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'weekly shop', note: 'the big one' }),
    )
  })

  it('edits the description in a dialog, keeping what the inline field holds', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Description (optional)'), 'short')
    await user.click(screen.getByRole('button', { name: 'Expand description' }))

    const dialog = screen.getByRole('dialog', { name: 'Description' })
    const area = within(dialog).getByRole('textbox')
    expect(area).toHaveValue('short')

    await user.type(area, ' and then some')
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))

    await waitForElementToBeRemoved(dialog)
    expect(screen.getByLabelText('Description (optional)')).toHaveValue('short and then some')
  })

  it('closes the description dialog from its close icon', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.click(screen.getByRole('button', { name: 'Expand description' }))
    const dialog = screen.getByRole('dialog', { name: 'Description' })
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))

    await waitForElementToBeRemoved(dialog)
  })

  it('does not submit the form from inside the description dialog', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.click(screen.getByRole('button', { name: 'Expand description' }))
    const dialog = screen.getByRole('dialog', { name: 'Description' })
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))

    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a zero amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '0')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Amount must be more than zero')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), 'abc')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('requires a category', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '10')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a category')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('edits an existing expense', async () => {
    const user = userEvent.setup()
    renderForm({
      expense: {
        id: 'exp-1',
        household_id: 'h-1',
        category_id: 'cat-groceries',
        amount_cents: 2499,
        occurred_on: '2026-07-20',
        label: 'shop',
        note: 'the weekly one',
        recurring_rule_id: null,
        created_at: '2026-07-20T10:00:00Z',
        category: { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('Amount')).toHaveValue('24.99')

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '30')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 'exp-1',
      amount_cents: 3000,
      category_id: 'cat-groceries',
      occurred_on: '2026-07-20',
      label: 'shop',
      note: 'the weekly one',
    })
  })
})
