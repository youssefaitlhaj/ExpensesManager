import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { usePullToRefresh, PULL_THRESHOLD } from './usePullToRefresh'

function touch(type: 'touchstart' | 'touchmove' | 'touchend', clientY?: number) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent & {
    touches: Array<{ clientY: number }>
  }
  if (clientY !== undefined) {
    Object.defineProperty(event, 'touches', { value: [{ clientY }] })
  }
  window.dispatchEvent(event)
}

function setScrollY(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
}

beforeEach(() => {
  setScrollY(0)
})

describe('usePullToRefresh', () => {
  it('starts with no pull in progress', () => {
    const { result } = renderHook(() => usePullToRefresh(vi.fn()))
    expect(result.current.pulling).toBe(false)
    expect(result.current.distance).toBe(0)
    expect(result.current.ready).toBe(false)
  })

  it('tracks distance while pulling down from the top', () => {
    const { result } = renderHook(() => usePullToRefresh(vi.fn()))

    act(() => {
      touch('touchstart', 100)
      touch('touchmove', 130)
    })

    expect(result.current.pulling).toBe(true)
    expect(result.current.distance).toBe(30)
    expect(result.current.ready).toBe(false)
  })

  it('does not engage when the page is not scrolled to the top', () => {
    setScrollY(200)
    const { result } = renderHook(() => usePullToRefresh(vi.fn()))

    act(() => {
      touch('touchstart', 100)
      touch('touchmove', 200)
    })

    expect(result.current.pulling).toBe(false)
    expect(result.current.distance).toBe(0)
  })

  it('ignores upward movement', () => {
    const { result } = renderHook(() => usePullToRefresh(vi.fn()))

    act(() => {
      touch('touchstart', 100)
      touch('touchmove', 60)
    })

    expect(result.current.pulling).toBe(false)
    expect(result.current.distance).toBe(0)
  })

  it('caps the visual distance at 1.5x the threshold', () => {
    const { result } = renderHook(() => usePullToRefresh(vi.fn()))

    act(() => {
      touch('touchstart', 0)
      touch('touchmove', PULL_THRESHOLD * 3)
    })

    expect(result.current.distance).toBe(PULL_THRESHOLD * 1.5)
  })

  it('marks ready once past the threshold, without firing onRefresh until release', () => {
    const onRefresh = vi.fn()
    const { result } = renderHook(() => usePullToRefresh(onRefresh))

    act(() => {
      touch('touchstart', 0)
      touch('touchmove', PULL_THRESHOLD)
    })

    expect(result.current.ready).toBe(true)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('fires onRefresh on release past the threshold, holding the indicator open', () => {
    const onRefresh = vi.fn()
    const { result } = renderHook(() => usePullToRefresh(onRefresh))

    act(() => {
      touch('touchstart', 0)
      touch('touchmove', PULL_THRESHOLD + 10)
      touch('touchend')
    })

    expect(onRefresh).toHaveBeenCalledTimes(1)
    // The indicator stays open at the threshold for the length of the reload
    // rather than snapping shut — collapsing first would make the gesture look
    // like it did nothing, then reload for no visible reason.
    expect(result.current.refreshing).toBe(true)
    expect(result.current.pulling).toBe(true)
    expect(result.current.distance).toBe(PULL_THRESHOLD)
  })

  it('does not fire onRefresh on release before the threshold', () => {
    const onRefresh = vi.fn()
    const { result } = renderHook(() => usePullToRefresh(onRefresh))

    act(() => {
      touch('touchstart', 0)
      touch('touchmove', PULL_THRESHOLD - 10)
      touch('touchend')
    })

    expect(onRefresh).not.toHaveBeenCalled()
    expect(result.current.distance).toBe(0)
  })
})
