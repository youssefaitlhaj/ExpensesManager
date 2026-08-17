import { describe, it, expect } from 'vitest'
import { projectProgress } from './projectProgress'

describe('projectProgress', () => {
  it('reports no target as its own state rather than as zero progress', () => {
    expect(projectProgress(150000, null)).toEqual({
      status: 'none',
      percent: 0,
      remaining_cents: null,
      over_cents: 0,
    })
  })

  it('treats a zero or negative target as no target', () => {
    expect(projectProgress(150000, 0).status).toBe('none')
    expect(projectProgress(150000, -100).status).toBe('none')
  })

  it('reports remaining and percent partway through', () => {
    expect(projectProgress(150000, 500000)).toEqual({
      status: 'ok',
      percent: 30,
      remaining_cents: 350000,
      over_cents: 0,
    })
  })

  it('warns from 80 percent of the target', () => {
    expect(projectProgress(399999, 500000).status).toBe('ok')
    expect(projectProgress(400000, 500000).status).toBe('warning')
  })

  it('reads exactly on target as complete, not over', () => {
    expect(projectProgress(500000, 500000)).toEqual({
      status: 'complete',
      percent: 100,
      remaining_cents: 0,
      over_cents: 0,
    })
  })

  it('reports overspend past the target', () => {
    expect(projectProgress(700000, 500000)).toEqual({
      status: 'over',
      percent: 140,
      remaining_cents: 0,
      over_cents: 200000,
    })
  })

  it('never reports negative remaining', () => {
    expect(projectProgress(900000, 500000).remaining_cents).toBe(0)
  })

  it('handles a project with nothing spent yet', () => {
    expect(projectProgress(0, 500000)).toEqual({
      status: 'ok',
      percent: 0,
      remaining_cents: 500000,
      over_cents: 0,
    })
  })
})
