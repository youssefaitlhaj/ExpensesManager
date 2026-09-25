import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { Budget, DashboardPayload } from '@/lib/types'

// A write that never lands: whatever shows up in the cache got there before
// the server answered.
vi.mock('@/lib/supabase', () => {
  const pending = () => new Promise(() => {})
  const chain = { eq: () => chain, then: (resolve: never) => pending().then(resolve) }
  return { supabase: { from: () => ({ upsert: pending, delete: () => chain }) } }
})
vi.mock('@/lib/useHouseholdId', () => ({ getHouseholdId: async () => 'h' }))

import { useSetBudget } from './useBudgets'
import { useSetFunBudget } from './useFunBudget'

function setup() {
  const client = new QueryClient()
  client.setQueryData<Budget[]>(['budgets', '2026-09-01'], [
    { id: 'b1', household_id: 'h', category_id: 'groceries', month: '2026-09-01', amount_cents: 40000 },
  ])
  client.setQueryData(['dashboard', '2026-09-01'], {
    fun_budget_cents: null,
    categories: [
      { category_id: 'groceries', name: 'Groceries', color: '#000', spent_cents: 0, budget_cents: 40000 },
      { category_id: 'transport', name: 'Transport', color: '#000', spent_cents: 0, budget_cents: null },
    ],
  } as unknown as DashboardPayload)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

const dashboard = (client: QueryClient) => client.getQueryData<DashboardPayload>(['dashboard', '2026-09-01'])!

describe('budget writes show up before the server answers', () => {
  it('adds a new budget to the list and the dashboard bars', async () => {
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useSetBudget(), { wrapper })
    act(() => result.current.mutate({ month: '2026-09-01', categoryId: 'transport', amountCents: 9000 }))

    await vi.waitFor(() =>
      expect(client.getQueryData<Budget[]>(['budgets', '2026-09-01'])).toHaveLength(2),
    )
    expect(dashboard(client).categories.find((c) => c.category_id === 'transport')?.budget_cents).toBe(9000)
  })

  it('clears a budget set to zero', async () => {
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useSetBudget(), { wrapper })
    act(() => result.current.mutate({ month: '2026-09-01', categoryId: 'groceries', amountCents: 0 }))

    await vi.waitFor(() =>
      expect(client.getQueryData<Budget[]>(['budgets', '2026-09-01'])).toEqual([]),
    )
    expect(dashboard(client).categories[0].budget_cents).toBeNull()
  })

  it('shows a fun budget override at once', async () => {
    const { client, wrapper } = setup()
    const { result } = renderHook(() => useSetFunBudget(), { wrapper })
    act(() => result.current.mutate({ month: '2026-09-01', amountCents: 25000 }))

    await vi.waitFor(() => expect(dashboard(client).fun_budget_cents).toBe(25000))
    expect(client.getQueryData(['fun-budget', '2026-09-01'])).toBe(25000)
  })
})
