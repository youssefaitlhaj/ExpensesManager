import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useMonthParam } from './useMonthParam'
import { currentMonthKey } from '@/lib/dates'

const wrapper = (initial: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
  }

describe('useMonthParam', () => {
  beforeEach(() => sessionStorage.clear())

  it('defaults to the current month when the param is absent', () => {
    const { result } = renderHook(() => useMonthParam(), { wrapper: wrapper('/') })
    expect(result.current.month).toBe(currentMonthKey())
  })

  it('reads a valid month from the search param', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-01'),
    })
    expect(result.current.month).toBe('2026-03-01')
  })

  it('falls back to the current month when the param is malformed', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=not-a-date'),
    })
    expect(result.current.month).toBe(currentMonthKey())
  })

  it('normalizes a mid-month date to the first of the month', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-17'),
    })
    expect(result.current.month).toBe('2026-03-01')
  })

  it('updates the month', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-01'),
    })
    act(() => result.current.setMonth('2026-04-01'))
    expect(result.current.month).toBe('2026-04-01')
  })

  it('keeps the chosen month on pages reached without ?month=', () => {
    const { result } = renderHook(
      () => ({ ...useMonthParam(), navigate: useNavigate() }),
      { wrapper: wrapper('/expenses?month=2026-03-01') },
    )
    act(() => result.current.setMonth('2026-05-01'))
    act(() => result.current.navigate('/recurring'))
    act(() => result.current.navigate('/budgets'))
    expect(result.current.month).toBe('2026-05-01')
  })

  it('remembers a month that arrives by URL, and a URL month wins', () => {
    const first = renderHook(() => useMonthParam(), { wrapper: wrapper('/?month=2026-02-01') })
    first.unmount()
    expect(renderHook(() => useMonthParam(), { wrapper: wrapper('/savings') }).result.current.month).toBe('2026-02-01')
    expect(renderHook(() => useMonthParam(), { wrapper: wrapper('/?month=2026-07-01') }).result.current.month).toBe('2026-07-01')
  })
})
