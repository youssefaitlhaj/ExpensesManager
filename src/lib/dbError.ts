type PostgrestLikeError = {
  code?: string
  message?: string
}

/** Generic, code-keyed messages for the Postgres errors this app can hit. */
const DEFAULT_MESSAGES: Record<string, string> = {
  '23505': 'That already exists.',
  '23503': 'This action conflicts with related data and cannot be completed.',
  '23514': 'That value is not allowed.',
  '42501': 'You do not have permission to do that.',
}

const FALLBACK_MESSAGE = 'Something went wrong. Please try again.'

/**
 * Map a Supabase/Postgres error to a user-facing message.
 *
 * - `overrides` lets a caller supply context-specific wording for a code it
 *   cares about (e.g. categories want "A category with that name already
 *   exists" for 23505 instead of the generic "That already exists.").
 * - Recognized codes without an override fall back to DEFAULT_MESSAGES.
 * - Unrecognized codes fall back to the error's own `message`, and finally
 *   to a last-resort generic string if there is no message either.
 */
export function mapDbError(err: unknown, overrides?: Record<string, string>): string {
  const { code, message } = (err ?? {}) as PostgrestLikeError

  if (code && overrides?.[code]) return overrides[code]
  if (code && DEFAULT_MESSAGES[code]) return DEFAULT_MESSAGES[code]

  return message || FALLBACK_MESSAGE
}
