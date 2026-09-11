import { onlineManager, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'

/**
 * Every write in the app is declared here rather than inline in its hook, for
 * one reason: a write made offline outlives the tab that made it.
 *
 * React Query pauses a mutation while the device is offline and resumes it on
 * reconnect, and the persister writes those paused mutations to storage. But a
 * function cannot be serialized -- after a reload, the restored mutation knows
 * its variables and nothing about what to do with them. `setMutationDefaults`
 * is how it finds its way back to a function, matched on `key`. A write whose
 * definition is not registered here is silently dropped on the next cold
 * start, so hooks are built from these definitions instead of duplicating
 * them.
 */
export type MutationDef<TVars, TData = void> = {
  /** Matched against a restored mutation to recover its function. */
  key: readonly unknown[]
  run: (vars: TVars, client: QueryClient) => Promise<TData>
  /** Runs once the write actually reaches the database -- on reconnect, for
   *  a write made offline. */
  invalidate?: (client: QueryClient, vars: TVars, data: TData) => void
  /** Applied to the cache the moment the write is made, so an offline edit is
   *  visible immediately instead of after the next sync. The patch is part of
   *  the cache, so it is persisted and survives a reload alongside the paused
   *  write itself. */
  optimistic?: (client: QueryClient, vars: TVars) => void
}

const REGISTRY: MutationDef<never, never>[] = []

export function defineMutation<TVars, TData = void>(def: MutationDef<TVars, TData>) {
  REGISTRY.push(def as unknown as MutationDef<never, never>)
  return def
}

function optionsFor<TVars, TData>(def: MutationDef<TVars, TData>, client: QueryClient) {
  return {
    mutationFn: (vars: TVars) => def.run(vars, client),
    onMutate: (vars: TVars) => {
      def.optimistic?.(client, vars)
    },
    onSuccess: (data: TData, vars: TVars) => {
      def.invalidate?.(client, vars, data)
    },
  }
}

/**
 * Teaches `client` how to finish every write that was paused when the app was
 * last closed. Must run before the persisted cache is restored -- a restored
 * mutation with no default is unrunnable.
 */
export function registerMutationDefaults(client: QueryClient) {
  for (const def of REGISTRY) client.setMutationDefaults(def.key, optionsFor(def, client))
}

/** The hook side of a definition: same key, so a paused write restored from
 *  storage and one made in this tab are the same thing. */
export function useOfflineMutation<TVars, TData = void>(def: MutationDef<TVars, TData>) {
  const client = useQueryClient()
  const mutation = useMutation({ mutationKey: def.key, ...optionsFor(def, client) })

  return {
    ...mutation,
    /**
     * A queued write is not a write in flight. Left as React Query reports it,
     * `isPending` stays true for as long as the device is offline, which would
     * leave every Save button disabled until the connection returns.
     */
    isPending: mutation.isPending && !mutation.isPaused,
    /**
     * Resolves with `undefined` once the write is safely queued, rather than
     * waiting for it to reach the database. React Query keeps a paused
     * mutation's promise open until it actually runs -- which offline could be
     * tomorrow -- and everything awaiting this is a form waiting to close.
     */
    mutateAsync: (vars: TVars): Promise<TData | undefined> => {
      const settled = mutation.mutateAsync(vars)
      if (onlineManager.isOnline()) return settled
      // Nothing awaits it now, so a failure when it finally syncs would
      // surface as an unhandled rejection.
      settled.catch(() => {})
      return Promise.resolve(undefined)
    },
  }
}
