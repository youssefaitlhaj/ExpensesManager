import { QueryClient } from '@tanstack/react-query'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client'
import { isDemo } from '@/demo/mode'

/** How long a cache restored from storage is still worth showing. A month's
 *  expenses from last week are better than an empty screen; from last quarter
 *  they are a lie. */
const MAX_AGE = 1000 * 60 * 60 * 24 * 7

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
      // Must outlive MAX_AGE, or a restored query is garbage-collected the
      // moment nothing is mounted against it and the restore was pointless.
      gcTime: MAX_AGE,
    },
    mutations: {
      // The default network mode already does the important half of offline
      // support: a write started with no connection is *paused* rather than
      // failed, and resumed when the connection returns. What it cannot do by
      // itself is survive the tab closing -- that is what persistence adds.
      retry: 0,
    },
  },
})

export const persister = createSyncStoragePersister({
  storage: typeof window === 'undefined' ? undefined : window.localStorage,
  // The demo keeps its own cache, so it never mixes with a real account's.
  key: isDemo ? 'expenger-demo-cache' : 'expenger-cache',
})

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: MAX_AGE,
  // Bump to discard every stored cache -- needed when a query's shape changes
  // and old entries would deserialize into something the app misreads.
  buster: 'v1',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => {
      // Storage is JSON, and useProjectTotals caches a Map, which JSON turns
      // into `{}` -- restoring it would hand the page an object with no .get.
      if (query.queryKey[0] === 'project-totals') return false
      return query.state.status === 'success'
    },
  },
}
