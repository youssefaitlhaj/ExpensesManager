import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ProjectExpenseForm } from './ProjectExpenseForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useProjectExpenses', () => ({
  useCreateProjectExpense: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateProjectExpense: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof ProjectExpenseForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ProjectExpenseForm {...props} />
    </QueryClientProvider>,
  )
}

const base = { projectId: 'p1', currency: 'USD', defaultDate: '2026-08-17', onDone: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('ProjectExpenseForm', () => {
  it('creates an expense with label, cents, and date', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ ...base, onDone })

    await user.type(screen.getByLabelText('What for'), 'Theory exam fee')
    await user.type(screen.getByLabelText('Amount'), '300')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Theory exam fee',
      amount_cents: 30000,
      occurred_on: '2026-08-17',
      note: null,
    })
    expect(onDone).toHaveBeenCalled()
  })

  it('defaults the date to the supplied default', () => {
    renderForm(base)
    expect(screen.getByLabelText('Date')).toHaveAttribute('data-value', '2026-08-17')
  })

  it('requires a label', async () => {
    const user = userEvent.setup()
    renderForm(base)

    await user.type(screen.getByLabelText('Amount'), '300')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Say what this was for')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('requires an amount above zero', async () => {
    const user = userEvent.setup()
    renderForm(base)

    await user.type(screen.getByLabelText('What for'), 'Free lesson')
    await user.type(screen.getByLabelText('Amount'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Amount must be more than zero')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('trims a note to null when left empty', async () => {
    const user = userEvent.setup()
    renderForm(base)

    await user.type(screen.getByLabelText('What for'), 'Lesson')
    await user.type(screen.getByLabelText('Amount'), '150')
    await user.type(screen.getByLabelText('Note (optional)'), '   ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(expect.objectContaining({ note: null }))
  })

  it('prefills and updates an existing expense', async () => {
    const user = userEvent.setup()
    renderForm({
      ...base,
      expense: {
        id: 'pe1',
        household_id: 'h',
        project_id: 'p1',
        label: 'Registration',
        amount_cents: 120000,
        occurred_on: '2026-08-03',
        note: 'Paid in cash',
        created_at: '2026-08-03T00:00:00Z',
      },
    })

    expect(screen.getByLabelText('What for')).toHaveValue('Registration')
    expect(screen.getByLabelText('Amount')).toHaveValue('1200.00')
    expect(screen.getByLabelText('Date')).toHaveAttribute('data-value', '2026-08-03')

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pe1', amount_cents: 120000, note: 'Paid in cash' }),
    )
    expect(createMutate).not.toHaveBeenCalled()
  })
})
