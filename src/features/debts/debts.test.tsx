import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { DebtWithRepayments } from '@/lib/types'
import { DebtsPage } from './DebtsPage'
import { RepaymentForm } from './RepaymentForm'
import { DebtForm } from './DebtForm'

const repay = vi.fn()
const createDebt = vi.fn()

const debt = (over: Partial<DebtWithRepayments>): DebtWithRepayments => ({
  id: 'd1',
  household_id: 'h',
  direction: 'lent',
  person: 'Sarah',
  amount_cents: 15000,
  currency: 'EUR',
  occurred_on: '2026-11-12',
  note: 'Concert tickets',
  created_at: '2026-11-12T00:00:00Z',
  debt_repayments: [],
  ...over,
})

const list: DebtWithRepayments[] = [
  debt({ debt_repayments: [{ id: 'r1', household_id: 'h', debt_id: 'd1', amount_cents: 5000, occurred_on: '2026-11-20', created_at: '' }] }),
  debt({ id: 'd2', person: 'Tom', currency: 'GBP', amount_cents: 4000, note: null }),
  debt({ id: 'd3', person: 'Mum', direction: 'borrowed', amount_cents: 100000, note: 'Car repair' }),
  debt({
    id: 'd4',
    person: 'Karim',
    amount_cents: 40000,
    debt_repayments: [{ id: 'r2', household_id: 'h', debt_id: 'd4', amount_cents: 40000, occurred_on: '2026-11-01', created_at: '' }],
  }),
]

vi.mock('./useDebts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./useDebts')>()),
  useDebts: () => ({ data: list, isLoading: false, error: null }),
  useAddRepayment: () => ({ mutateAsync: repay, isPending: false }),
  useCreateDebt: () => ({ mutateAsync: createDebt, isPending: false }),
  useUpdateDebt: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteDebt: () => ({ mutate: vi.fn() }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({ data: { currency: 'EUR', locale: 'en-IE', save_percent: 20 }, isLoading: false }),
}))

beforeEach(() => vi.clearAllMocks())

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/debts']}>
      <DebtsPage />
    </MemoryRouter>,
  )

describe('DebtsPage', () => {
  it('totals what is owed each way, per currency, never converted', () => {
    renderPage()
    // Sarah €100 left + Tom £40; Mum €1,000 the other way. Karim is settled.
    expect(screen.getByTestId('owed-to-you')).toHaveTextContent('€100.00 · £40.00')
    expect(screen.getByTestId('you-owe')).toHaveTextContent('€1,000.00')
  })

  it('lists open entries with what is left, and moves settled ones aside', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText('Sarah')).toBeInTheDocument()
    expect(screen.getByText('left of €150.00')).toBeInTheDocument()
    expect(screen.queryByText('Karim')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Settled · 1' }))
    expect(screen.getByText('Karim')).toBeInTheDocument()
    expect(screen.queryByText('Sarah')).not.toBeInTheDocument()
  })
})

describe('RepaymentForm', () => {
  it('records a part repayment in the debt’s own currency', async () => {
    const user = userEvent.setup()
    render(<RepaymentForm debt={list[0]} locale="en-IE" onDone={vi.fn()} />)
    const amount = screen.getByLabelText('Amount (EUR)')
    expect(amount).toHaveValue('100.00')
    await user.clear(amount)
    await user.type(amount, '40')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(repay).toHaveBeenCalledWith(expect.objectContaining({ debt_id: 'd1', amount_cents: 4000 }))
  })

  it('refuses more than is left', async () => {
    const user = userEvent.setup()
    render(<RepaymentForm debt={list[0]} locale="en-IE" onDone={vi.fn()} />)
    await user.clear(screen.getByLabelText('Amount (EUR)'))
    await user.type(screen.getByLabelText('Amount (EUR)'), '150')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Only €100.00 is left to pay back.')).toBeInTheDocument()
    expect(repay).not.toHaveBeenCalled()
  })
})

describe('DebtForm', () => {
  it('records money borrowed, in the chosen currency', async () => {
    const user = userEvent.setup()
    render(<DebtForm onDone={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'I borrowed money' }))
    await user.type(screen.getByLabelText('Who lent you money?'), 'Mum')
    await user.type(screen.getByLabelText('Amount'), '250')
    await user.click(screen.getByRole('combobox', { name: 'Currency' }))
    await user.click(screen.getByRole('option', { name: 'GBP' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(createDebt).toHaveBeenCalledWith(
      expect.objectContaining({ direction: 'borrowed', person: 'Mum', amount_cents: 25000, currency: 'GBP' }),
    )
  })

  it('asks who, when the name is missing', async () => {
    const user = userEvent.setup()
    render(<DebtForm onDone={vi.fn()} />)
    await user.type(screen.getByLabelText('Amount'), '20')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('Who did you lend to?', { selector: '[role="alert"]' })).toBeInTheDocument()
    expect(createDebt).not.toHaveBeenCalled()
  })
})
