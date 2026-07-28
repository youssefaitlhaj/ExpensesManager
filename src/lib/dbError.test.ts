import { describe, it, expect } from 'vitest'
import { mapDbError } from './dbError'

describe('mapDbError', () => {
  it('maps a unique violation (23505)', () => {
    expect(mapDbError({ code: '23505', message: 'duplicate key value' })).toBe(
      'That already exists.',
    )
  })

  it('maps a foreign key violation (23503)', () => {
    expect(mapDbError({ code: '23503', message: 'violates foreign key constraint' })).toBe(
      'This action conflicts with related data and cannot be completed.',
    )
  })

  it('maps a check violation (23514)', () => {
    expect(mapDbError({ code: '23514', message: 'violates check constraint' })).toBe(
      'That value is not allowed.',
    )
  })

  it('maps an RLS denial (42501)', () => {
    expect(mapDbError({ code: '42501', message: 'permission denied' })).toBe(
      'You do not have permission to do that.',
    )
  })

  it('lets a caller override a specific code with context-specific wording', () => {
    expect(
      mapDbError(
        { code: '23505', message: 'duplicate key value' },
        { '23505': 'A category with that name already exists' },
      ),
    ).toBe('A category with that name already exists')
  })

  it('leaves other codes unaffected when an override is supplied for a different code', () => {
    expect(
      mapDbError(
        { code: '23503', message: 'violates foreign key constraint' },
        { '23505': 'A category with that name already exists' },
      ),
    ).toBe('This action conflicts with related data and cannot be completed.')
  })

  it('falls back to the error message for an unrecognized code', () => {
    expect(mapDbError({ code: '99999', message: 'something unexpected' })).toBe(
      'something unexpected',
    )
  })

  it('falls back to a last-resort string when there is no code or message', () => {
    expect(mapDbError({})).toBe('Something went wrong. Please try again.')
  })

  it('falls back to a last-resort string for a non-object error', () => {
    expect(mapDbError(null)).toBe('Something went wrong. Please try again.')
  })
})
