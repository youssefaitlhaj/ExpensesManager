import { describe, it, expect } from 'vitest'
import { projectSavings } from './projection'

describe('projectSavings', () => {
  it('projects a linear balance forward month by month', () => {
    const points = projectSavings(100000, 50000, 3)
    expect(points).toEqual([
      { month: 1, balanceCents: 150000 },
      { month: 2, balanceCents: 200000 },
      { month: 3, balanceCents: 250000 },
    ])
  })

  it('returns exactly `months` points', () => {
    expect(projectSavings(0, 1000, 12)).toHaveLength(12)
  })

  it('handles a zero monthly rate as a flat line', () => {
    const points = projectSavings(50000, 0, 2)
    expect(points).toEqual([
      { month: 1, balanceCents: 50000 },
      { month: 2, balanceCents: 50000 },
    ])
  })

  it('handles a negative monthly rate as a shrinking balance', () => {
    const points = projectSavings(100000, -20000, 2)
    expect(points).toEqual([
      { month: 1, balanceCents: 80000 },
      { month: 2, balanceCents: 60000 },
    ])
  })

  it('returns an empty array for zero months', () => {
    expect(projectSavings(100000, 5000, 0)).toEqual([])
  })
})
