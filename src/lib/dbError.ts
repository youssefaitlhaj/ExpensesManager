type PostgrestLikeError = {
  code?: string
  message?: string
}

/**
 * Generic, code-keyed messages for the Postgres errors this app can hit.
 * Values are translation keys (see src/lib/i18n), not English text --
 * `overrides` passed by callers must be keys too. The one exception is an
 * *unrecognized* code, which falls back to the raw DB message below: that's
 * arbitrary server text with no key to translate, so it stays untranslated.
 */
const DEFAULT_MESSAGES: Record<string, string> = {
  '23505': 'errors.alreadyExists',
  '23503': 'errors.conflict',
  '23514': 'errors.notAllowed',
  '42501': 'errors.noPermission',
}

const FALLBACK_MESSAGE = 'errors.generic'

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
