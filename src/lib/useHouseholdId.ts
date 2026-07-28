import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export const householdIdKey = ['household-id'] as const

async function fetchHouseholdId(): Promise<string> {
  // RLS restricts household_members to the caller's own rows. order() makes
  // the pick deterministic if a user is ever a member of more than one
  // household (nothing in the schema rules that out — the household_id
  // design exists precisely so sharing/multi-household can be added later),
  // mirroring how Task 5's SQL functions pick a household for the same
  // reason.
  const { data, error } = await supabase
    .from('household_members')
    .select('household_id')
    .order('household_id')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new Error(
      'No household found for the current user. The signup trigger should have created one.',
    )
  }
  return data.household_id
}

/**
 * The caller's household id. Stable for the lifetime of the session, so
 * staleTime is Infinity — a signed-in user's household does not change
 * mid-session.
 */
export function useHouseholdId() {
  return useQuery({
    queryKey: householdIdKey,
    queryFn: fetchHouseholdId,
    staleTime: Infinity,
  })
}

/**
 * Non-hook accessor for use inside mutationFn callbacks, which run outside
 * React's render cycle. Reads from the query cache when a value is already
 * there (populated by useHouseholdId, or by a prior call to this function),
 * so repeat mutations don't re-fetch — only the first call in a session
 * hits the network.
 */
export function getHouseholdId(queryClient: QueryClient): Promise<string> {
  return queryClient.ensureQueryData({
    queryKey: householdIdKey,
    queryFn: fetchHouseholdId,
    staleTime: Infinity,
  })
}
