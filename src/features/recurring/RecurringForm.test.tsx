import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { RecurringForm } from './RecurringForm'
import type { RecurringRule } from '@/lib/types'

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

const rule = (over: Partial<RecurringRule> = {}): RecurringRule => ({
  id: 'rule-1',
  household_id: 'h-1',
  category_id: 'cat-rent',
  label: 'Rent',
  amount_cents: 80000,
  day_of_month: 1,
  start_month: '2026-01-01',
  start_date: '2026-01-01',
  repeat_unit: 'month',
  repeat_every: 1,
  end_month: null,
  is_active: true,
  is_loan: false,
  ...over,
})

async function fillBasics(user: ReturnType<typeof userEvent.setup>, label = 'Rent', amount = '800') {
  await user.type(screen.getByLabelText('Label'), label)
  await user.type(screen.getByLabelText('Amount'), amount)
  await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
}

// The form is rendered for July 2026, a month other than today's, so a new
// rule's first charge defaults to the 1st of that month.
const monthlyFromJuly = {
  repeat_unit: 'month',
  repeat_every: 1,
  start_date: '2026-07-01',
  day_of_month: 1,
  start_month: '2026-07-01',
}

describe('RecurringForm', () => {
  it('creates a monthly rule from the viewed month by default', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Rent',
      amount_cents: 80000,
      category_id: 'cat-rent',
      ...monthlyFromJuly,
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('creates a rule every 3 months from a chosen first charge', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user, 'Insurance', '300')
    await user.clear(screen.getByLabelText('Repeats every'))
    await user.type(screen.getByLabelText('Repeats every'), '3')
    await user.clear(screen.getByLabelText('First charge on'))
    await user.type(screen.getByLabelText('First charge on'), '2026-07-31')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({
        repeat_unit: 'month',
        repeat_every: 3,
        start_date: '2026-07-31',
        day_of_month: 31,
        start_month: '2026-07-01',
      }),
    )
  })

  it('creates a rule every 10 days', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user, 'Cleaner', '50')
    await user.clear(screen.getByLabelText('Repeats every'))
    await user.type(screen.getByLabelText('Repeats every'), '10')
    await user.selectOptions(screen.getByLabelText('Repeat unit'), 'day')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ repeat_unit: 'day', repeat_every: 10 }),
    )
  })

  it('pluralizes the unit after the number', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    const unit = screen.getByLabelText('Repeat unit')
    expect(within(unit).getByRole('option', { name: 'month' })).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Repeats every'))
    await user.type(screen.getByLabelText('Repeats every'), '3')
    expect(within(unit).getByRole('option', { name: 'months' })).toBeInTheDocument()
  })

  it.each(['0', '367', '1.5'])('rejects an interval of %s', async (value) => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user)
    await user.clear(screen.getByLabelText('Repeats every'))
    await user.type(screen.getByLabelText('Repeats every'), value)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a whole number from 1 to 366')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('requires a first charge date', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user)
    await user.clear(screen.getByLabelText('First charge on'))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a date')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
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

  it('edits an existing rule and keeps its schedule', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: rule({ repeat_unit: 'week', repeat_every: 2, start_date: '2026-01-15', day_of_month: 15 }),
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('Repeats every')).toHaveValue(2)
    expect(screen.getByLabelText('Repeat unit')).toHaveValue('week')
    expect(screen.getByLabelText('First charge on')).toHaveValue('2026-01-15')

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '850')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 'rule-1',
      label: 'Rent',
      amount_cents: 85000,
      category_id: 'cat-rent',
      repeat_unit: 'week',
      repeat_every: 2,
      start_date: '2026-01-15',
      day_of_month: 15,
      start_month: '2026-01-01',
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('creates a rule with an end month', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await fillBasics(user)
    await user.type(screen.getByLabelText('End month (optional)'), '2026-12')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ ...monthlyFromJuly, end_month: '2026-12-01' }),
    )
  })

  it('prefills an existing end month for editing', () => {
    renderForm({ rule: rule({ end_month: '2026-12-01' }), onDone: vi.fn() })

    expect(screen.getByLabelText('End month (optional)')).toHaveValue('2026-12')
  })

  it('rejects an end month before the first charge', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: rule({ start_date: '2026-06-10', start_month: '2026-06-01', day_of_month: 10 }),
      onDone: vi.fn(),
    })

    await user.type(screen.getByLabelText('End month (optional)'), '2026-01')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('End month can’t be before the first charge')).toBeInTheDocument()
    expect(updateMutate).not.toHaveBeenCalled()
  })

  it('defaults the loan flag to true when the caller sets defaultIsLoan', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn(), defaultIsLoan: true })

    await fillBasics(user, 'Car loan', '350')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Car loan',
      amount_cents: 35000,
      category_id: 'cat-rent',
      ...monthlyFromJuly,
      end_month: null,
      is_active: true,
      is_loan: true,
    })
  })
})
