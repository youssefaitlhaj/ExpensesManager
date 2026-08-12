import { describe, it, expect } from 'vitest'
import { mapDbError } from './dbError'

describe('mapDbError', () => {
  it('maps a unique violation (23505)', () => {
    expect(mapDbError({ code: '23505', message: 'duplicate key value' })).toBe(
      'errors.alreadyExists',
    )
  })

  it('maps a foreign key violation (23503)', () => {
    expect(mapDbError({ code: '23503', message: 'violates foreign key constraint' })).toBe(
      'errors.conflict',
    )
  })

  it('maps a check violation (23514)', () => {
    expect(mapDbError({ code: '23514', message: 'violates check constraint' })).toBe(
      'errors.notAllowed',
    )
  })

  it('maps an RLS denial (42501)', () => {
    expect(mapDbError({ code: '42501', message: 'permission denied' })).toBe(
      'errors.noPermission',
    )
  })

  it('lets a caller override a specific code with context-specific wording', () => {
    expect(
      mapDbError(
        { code: '23505', message: 'duplicate key value' },
        { '23505': 'errors.categoryNameExists' },
      ),
    ).toBe('errors.categoryNameExists')
  })

  it('leaves other codes unaffected when an override is supplied for a different code', () => {
    expect(
      mapDbError(
        { code: '23503', message: 'violates foreign key constraint' },
        { '23505': 'errors.categoryNameExists' },
      ),
    ).toBe('errors.conflict')
  })

  it('falls back to the error message for an unrecognized code', () => {
    expect(mapDbError({ code: '99999', message: 'something unexpected' })).toBe(
      'something unexpected',
    )
  })

  it('falls back to a last-resort string when there is no code or message', () => {
    expect(mapDbError({})).toBe('errors.generic')
  })

  it('falls back to a last-resort string for a non-object error', () => {
    expect(mapDbError(null)).toBe('errors.generic')
  })
})
