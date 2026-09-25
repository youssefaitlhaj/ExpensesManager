import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const rpc = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }))

import { materializeThroughNow } from './materialize'

const months = () => rpc.mock.calls.map(([, params]) => (params as { p_month: string }).p_month).sort()

beforeEach(() => {
  rpc.mockReset()
  rpc.mockResolvedValue({ error: null })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 25))
})

afterEach(() => vi.useRealTimers())

describe('materializeThroughNow', () => {
  it('fills in every month from the start through the current one', async () => {
    await materializeThroughNow('2026-06-01')
    expect(months()).toEqual(['2026-06-01', '2026-07-01', '2026-08-01', '2026-09-01'])
  })

  it('does nothing for a rule that starts later', async () => {
    await materializeThroughNow('2026-11-01')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reaches back two years at most', async () => {
    await materializeThroughNow('2019-01-01')
    expect(months()).toHaveLength(24)
    expect(months()[0]).toBe('2024-10-01')
  })

  it('fails when the database refuses', async () => {
    rpc.mockResolvedValue({ error: new Error('nope') })
    await expect(materializeThroughNow('2026-09-01')).rejects.toThrow('nope')
  })
})
