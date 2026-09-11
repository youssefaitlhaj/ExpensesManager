import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { expensesKey, isPendingExpense, useCreateExpense, useDeleteExpense, useUpdateExpense } from './useExpenses'
import type { ExpenseWithCategory } from '@/lib/types'

const groceries = { id: 'cat-groceries', name: 'Groceries', color: '#12a150' }

const existing: ExpenseWithCategory = {
  id: 'e1', household_id: 'h', category_id: groceries.id, amount_cents: 2500,
  occurred_on: '2026-07-20', label: 'Coffee', note: null, recurring_rule_id: null,
  created_at: '2026-07-20T12:00:00Z', category: groceries,
}

let client: QueryClient

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const july = () => client.getQueryData<ExpenseWithCategory[]>(expensesKey('2026-07-01')) ?? []

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: 0 } } })
  client.setQueryData(['categories'], [groceries])
  client.setQueryData(expensesKey('2026-07-01'), [existing])
  // Nothing here should reach the network: every write is made offline.
  onlineManager.setOnline(false)
})

afterEach(() => onlineManager.setOnline(true))

describe('expenses written offline', () => {
  it('shows a new expense in its month straight away', async () => {
    const { result } = renderHook(() => useCreateExpense(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        category_id: groceries.id,
        amount_cents: 4000,
        occurred_on: '2026-07-22',
        label: 'Market',
        note: null,
      }),
    )

    expect(july()).toHaveLength(2)
    const [added] = july()
    expect(added.label).toBe('Market')
    // Resolved from the cached categories, so the row has its colour and name
    // rather than rendering as uncategorized until it syncs.
    expect(added.category).toEqual(groceries)
    expect(isPendingExpense(added)).toBe(true)
    expect(isPendingExpense(existing)).toBe(false)
  })

  it('files the new expense under the month it happened in', async () => {
    client.setQueryData(expensesKey('2026-08-01'), [])
    const { result } = renderHook(() => useCreateExpense(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        category_id: groceries.id,
        amount_cents: 1000,
        occurred_on: '2026-08-03',
        label: 'August',
        note: null,
      }),
    )

    expect(july()).toHaveLength(1)
    expect(client.getQueryData<ExpenseWithCategory[]>(expensesKey('2026-08-01'))).toHaveLength(1)
  })

  it('applies an edit at once, without duplicating the row', async () => {
    const { result } = renderHook(() => useUpdateExpense(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        id: 'e1',
        category_id: groceries.id,
        amount_cents: 3000,
        occurred_on: '2026-07-20',
        label: 'Coffee and cake',
        note: null,
      }),
    )

    expect(july()).toHaveLength(1)
    expect(july()[0].amount_cents).toBe(3000)
    expect(july()[0].label).toBe('Coffee and cake')
  })

  it('moves an edited expense when its date leaves the month', async () => {
    client.setQueryData(expensesKey('2026-08-01'), [])
    const { result } = renderHook(() => useUpdateExpense(), { wrapper })

    await act(() =>
      result.current.mutateAsync({
        id: 'e1',
        category_id: groceries.id,
        amount_cents: 2500,
        occurred_on: '2026-08-01',
        label: 'Coffee',
        note: null,
      }),
    )

    expect(july()).toHaveLength(0)
    expect(client.getQueryData<ExpenseWithCategory[]>(expensesKey('2026-08-01'))).toHaveLength(1)
  })

  it('removes a deleted expense at once', async () => {
    const { result } = renderHook(() => useDeleteExpense(), { wrapper })

    await act(() => result.current.mutateAsync('e1'))

    expect(july()).toHaveLength(0)
  })
})
