import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SavingsEntryForm } from './SavingsEntryForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useSavingsEntries', () => ({
  useCreateSavingsEntry: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateSavingsEntry: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof SavingsEntryForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SavingsEntryForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('SavingsEntryForm', () => {
  it('records a deposit as a positive amount', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone })

    await user.type(screen.getByLabelText('Amount'), '500')
    await user.type(screen.getByLabelText('Note (optional)'), 'Bonus')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: 50000,
      occurred_on: '2026-07-26',
      note: 'Bonus',
    })
    expect(onDone).toHaveBeenCalled()
  })

  it('records a withdrawal as a negative amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.click(screen.getByRole('radio', { name: 'Withdrawal' }))
    await user.type(screen.getByLabelText('Amount'), '200')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: -20000,
      occurred_on: '2026-07-26',
      note: null,
    })
  })

  it('defaults to a deposit', () => {
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })
    expect(screen.getByRole('radio', { name: 'Deposit' })).toBeChecked()
  })

  it('rejects a zero amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Amount must be more than zero')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('loads a negative entry as a withdrawal with a positive field', () => {
    renderForm({
      entry: {
        id: 's1',
        household_id: 'h',
        occurred_on: '2026-07-10',
        amount_cents: -20000,
        note: 'Car repair',
        created_at: '2026-07-10T00:00:00Z',
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    expect(screen.getByRole('radio', { name: 'Withdrawal' })).toBeChecked()
    expect(screen.getByLabelText('Amount')).toHaveValue('200.00')
  })

  it('edits an existing entry', async () => {
    const user = userEvent.setup()
    renderForm({
      entry: {
        id: 's1',
        household_id: 'h',
        occurred_on: '2026-07-10',
        amount_cents: 50000,
        note: 'Bonus',
        created_at: '2026-07-10T00:00:00Z',
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '600')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 's1',
      amount_cents: 60000,
      occurred_on: '2026-07-10',
      note: 'Bonus',
    })
  })
})
