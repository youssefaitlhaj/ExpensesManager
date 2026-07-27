import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useMonthParam } from './useMonthParam'
import { currentMonthKey } from '@/lib/dates'

const wrapper = (initial: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
  }

describe('useMonthParam', () => {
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
})
