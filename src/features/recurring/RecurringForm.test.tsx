import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { RecurringForm } from './RecurringForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useRecurringRules', () => ({
  useCreateRule: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateRule: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [{ id: 'cat-rent', name: 'Rent', color: '#3b6ef6' }],
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof RecurringForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/recurring?month=2026-07-01']}>
        <RecurringForm {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('RecurringForm', () => {
  it('creates a rule with cents and a day of month', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '5')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Rent',
      amount_cents: 80000,
      category_id: 'cat-rent',
      day_of_month: 5,
      start_month: '2026-07-01',
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('rejects a day above 28', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '31')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a day from 1 to 28')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a day below 1', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a day from 1 to 28')).toBeInTheDocument()
  })

  it('requires a label', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a label')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('edits an existing rule and preserves its start month', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-01-01',
        end_month: null,
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '850')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 'rule-1',
      label: 'Rent',
      amount_cents: 85000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-01-01',
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('creates a rule with an end month', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.type(screen.getByLabelText('End month (optional)'), '2026-12')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Rent',
      amount_cents: 80000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-07-01',
      end_month: '2026-12-01',
      is_active: true,
      is_loan: false,
    })
  })

  it('prefills an existing end month for editing', () => {
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-01-01',
        end_month: '2026-12-01',
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('End month (optional)')).toHaveValue('2026-12')
  })

  it('rejects an end month before the start month', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-06-01',
        end_month: null,
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    await user.type(screen.getByLabelText('End month (optional)'), '2026-01')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('End month must be on or after the start month')).toBeInTheDocument()
    expect(updateMutate).not.toHaveBeenCalled()
  })

  it('defaults the loan flag to true when the caller sets defaultIsLoan', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn(), defaultIsLoan: true })

    await user.type(screen.getByLabelText('Label'), 'Car loan')
    await user.type(screen.getByLabelText('Amount'), '350')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Car loan',
      amount_cents: 35000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-07-01',
      end_month: null,
      is_active: true,
      is_loan: true,
    })
  })
})
