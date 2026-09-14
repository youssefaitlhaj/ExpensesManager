import type { Mutation, QueryClient } from '@tanstack/react-query'
import { findDefinition, type ConflictSection } from '@/lib/offlineMutations'
import { formatMoney } from '@/lib/money'
import { releaseQueue } from '@/lib/syncGate'

/** One field that says two different things on the two sides. */
export type ConflictField = {
  field: string
  /** Already formatted for display -- money as money, a missing row as null. */
  server: string | null
  local: string | null
}

export type Conflict = {
  mutationId: number
  section: ConflictSection
  caption: string
  fields: ConflictField[]
}

type Money = { currency: string; locale: string }

function format(value: unknown, isMoney: boolean, money: Money): string | null {
  if (value === null || value === undefined) return null
  if (isMoney && typeof value === 'number') return formatMoney(value, money.currency, money.locale)
  return String(value)
}

/**
 * Compares every queued write against what the database holds now.
 *
 * "Contradicts" is deliberately literal: the same field, a different value.
 * There is no version column to compare against, so a write that merely
 * re-states what the server already says is not a conflict, and a row nobody
 * else touched while you were offline produces nothing to ask about -- which
 * is the overwhelmingly common case, and it must stay silent.
 */
export async function detectConflicts(client: QueryClient, money: Money): Promise<Conflict[]> {
  const paused = client
    .getMutationCache()
    .getAll()
    .filter((mutation) => mutation.state.isPaused)

  const conflicts = await Promise.all(paused.map((mutation) => conflictFor(mutation, client, money)))
  return conflicts.filter((conflict): conflict is Conflict => conflict !== null)
}

async function conflictFor(
  mutation: Mutation<unknown, Error, unknown, unknown>,
  client: QueryClient,
  money: Money,
): Promise<Conflict | null> {
  const spec = findDefinition(mutation.options.mutationKey)?.conflict
  if (!spec) return null

  const vars = mutation.state.variables as never
  let server: Record<string, unknown> | null
  try {
    server = await spec.server(vars)
  } catch {
    // A failed lookup is not evidence of a clash. Let the write go and let it
    // fail on its own terms if the network is really gone again.
    return null
  }

  const local = spec.local(vars)
  const fields: ConflictField[] = []

  for (const [field, localValue] of Object.entries(local)) {
    const serverValue = server?.[field] ?? null
    const isMoney = spec.money?.includes(field) ?? false
    // A row deleted elsewhere clashes with every field of an edit to it.
    if (server !== null && String(serverValue ?? '') === String(localValue ?? '')) continue
    fields.push({
      field,
      server: format(serverValue, isMoney, money),
      local: format(localValue, isMoney, money),
    })
  }

  if (fields.length === 0) return null

  return {
    mutationId: mutation.mutationId,
    section: spec.section,
    caption: spec.caption(vars, server, client),
    fields,
  }
}

/** Send the queued writes as they are: this device wins. */
export function keepLocal() {
  releaseQueue()
}

/**
 * Drop the queued writes that clash and let the rest through. The optimistic
 * rows they put in the cache go with them -- refetching is what puts the
 * server's version back on screen.
 */
export function keepServer(client: QueryClient, conflicts: Conflict[]) {
  const clashing = new Set(conflicts.map((conflict) => conflict.mutationId))
  const cache = client.getMutationCache()

  for (const mutation of cache.getAll()) {
    if (clashing.has(mutation.mutationId)) cache.remove(mutation)
  }

  releaseQueue()
  client.invalidateQueries()
}
