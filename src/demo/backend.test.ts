import { beforeEach, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { addMonths, currentMonthKey } from '@/lib/dates'
import { DEMO_AUTH_KEY, DEMO_HOUSEHOLD_ID, demoFetch } from './backend'
import { startDemo } from './seed'

// A real Supabase client, so the queries are built exactly as the app builds them.
const client = () =>
  createClient('https://demo.invalid', 'demo', {
    auth: { storageKey: DEMO_AUTH_KEY, autoRefreshToken: false },
    global: { fetch: demoFetch },
  })

const month = currentMonthKey()

describe('demo backend', () => {
  beforeEach(() => {
    localStorage.clear()
    startDemo()
  })

  it('signs the demo user in without a network', async () => {
    const { data } = await client().auth.getSession()
    expect(data.session?.user.email).toBe('demo@example.com')
  })

  it('answers single, maybeSingle, filters, order and embeds', async () => {
    const supabase = client()
    const { data: member } = await supabase.from('household_members').select('household_id').limit(1).maybeSingle()
    expect(member).toEqual({ household_id: DEMO_HOUSEHOLD_ID })

    const { data: settings, error } = await supabase.from('household_settings').select('*').single()
    expect(error).toBeNull()
    expect(settings.currency).toBe('EUR')

    const { data: expenses } = await supabase
      .from('expenses')
      .select('*, category:categories(id, name, color)')
      .gte('occurred_on', month)
      .lt('occurred_on', addMonths(month, 1))
      .order('occurred_on', { ascending: false })
    expect(expenses!.length).toBeGreaterThan(5)
    expect(expenses![0].category).toEqual({ id: expect.any(String), name: expect.any(String), color: expect.any(String) })
    const dates = expenses!.map((e) => e.occurred_on)
    expect(dates).toEqual([...dates].sort().reverse())

    const { data: debts } = await supabase.from('debts').select('*, debt_repayments(*)')
    expect(debts!.find((d) => d.person === 'Sam')!.debt_repayments).toHaveLength(1)
  })

  it('computes the dashboard and savings from the seeded data', async () => {
    const supabase = client()
    const { data: dashboard } = await supabase.rpc('month_dashboard', { p_month: month })
    expect(dashboard.salary_cents).toBe(510_000)
    expect(dashboard.fixed_cents).toBeGreaterThan(0)
    expect(dashboard.categories.length).toBeGreaterThan(0)

    const { data: savings } = await supabase.rpc('savings_balance', { p_month: month })
    expect(savings.total_cents).toBe(savings.accrued_cents + savings.manual_cents)
    expect(savings.accrued_cents).toBeGreaterThan(0)
  })

  it('keeps writes across a reload, upserts in place, and does not bring back a deleted recurring charge', async () => {
    const supabase = client()
    const groceries = (await supabase.from('categories').select('*').eq('name', 'Groceries').single()).data
    const before = (await supabase.rpc('month_dashboard', { p_month: month })).data.spent_cents

    await supabase.from('expenses').insert({ household_id: DEMO_HOUSEHOLD_ID, category_id: groceries.id, amount_cents: 1234, occurred_on: month })
    await supabase.from('budgets').upsert(
      { household_id: DEMO_HOUSEHOLD_ID, category_id: groceries.id, month, amount_cents: 99_00 },
      { onConflict: 'household_id,category_id,month' },
    )
    const { data: rent } = await supabase.from('expenses').select('id').eq('label', 'Rent').gte('occurred_on', month)
    await supabase.from('expenses').delete().eq('id', rent![0].id)

    startDemo() // a reload
    const again = client()
    expect((await again.rpc('month_dashboard', { p_month: month })).data.spent_cents).toBe(before + 1234 - 145_000)
    const { data: budgets } = await again.from('budgets').select('*').eq('month', month).eq('category_id', groceries.id)
    expect(budgets).toEqual([expect.objectContaining({ amount_cents: 99_00 })])
    expect((await again.rpc('ensure_recurring_materialized', { p_month: month })).data).toBe(0)
  })
})
