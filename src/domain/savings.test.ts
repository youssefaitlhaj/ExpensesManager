import { describe, it, expect } from 'vitest'
import { splitRemaining, DEFAULT_SAVE_PERCENT } from './savings'

describe('splitRemaining', () => {
  it('defaults to a 60/40 split', () => {
    expect(DEFAULT_SAVE_PERCENT).toBe(60)
  })

  it('splits what is left of the salary', () => {
    const result = splitRemaining(500_000, 100_000, 60)
    expect(result.remainingCents).toBe(400_000)
    expect(result.saveCents).toBe(240_000)
    expect(result.funCents).toBe(160_000)
  })

  it('always has the two buckets sum to the remainder', () => {
    // 33% of 100_001 is 33_000.33 — fun takes the leftover cent so nothing is lost.
    const result = splitRemaining(100_001, 0, 33)
    expect(result.saveCents + result.funCents).toBe(result.remainingCents)
    expect(result.saveCents).toBe(33_000)
    expect(result.funCents).toBe(67_001)
  })

  it('gives everything to saving at 100 percent', () => {
    const result = splitRemaining(500_000, 100_000, 100)
    expect(result.saveCents).toBe(400_000)
    expect(result.funCents).toBe(0)
  })

  it('gives everything to fun at 0 percent', () => {
    const result = splitRemaining(500_000, 100_000, 0)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(400_000)
  })

  it('shrinks both buckets as spending rises', () => {
    const early = splitRemaining(500_000, 100_000, 60)
    const later = splitRemaining(500_000, 300_000, 60)
    expect(later.saveCents).toBeLessThan(early.saveCents)
    expect(later.funCents).toBeLessThan(early.funCents)
  })

  it('zeroes both buckets when spending exceeds the salary', () => {
    const result = splitRemaining(500_000, 600_000, 60)
    expect(result.remainingCents).toBe(-100_000)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(0)
  })

  it('zeroes both buckets when no salary is set', () => {
    const result = splitRemaining(0, 0, 60)
    expect(result.remainingCents).toBe(0)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(0)
  })

  it('clamps a percentage above 100', () => {
    expect(splitRemaining(100_000, 0, 150).saveCents).toBe(100_000)
  })

  it('clamps a negative percentage', () => {
    expect(splitRemaining(100_000, 0, -20).saveCents).toBe(0)
  })
})
