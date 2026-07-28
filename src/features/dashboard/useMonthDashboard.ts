import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MonthKey } from '@/lib/dates'
import type { DashboardPayload } from '@/lib/types'

export const dashboardKey = (month: MonthKey) => ['dashboard', month] as const

/**
 * Materializing before fetching guarantees the dashboard includes this month's
 * recurring expenses on the very first visit. The RPC is idempotent, so calling
 * it on every load is safe.
 */
export function useMonthDashboard(month: MonthKey) {
  return useQuery({
    queryKey: dashboardKey(month),
    queryFn: async (): Promise<DashboardPayload> => {
      const { error: rpcError } = await supabase.rpc('ensure_recurring_materialized', {
        p_month: month,
      })
      if (rpcError) throw rpcError

      const { data, error } = await supabase.rpc('month_dashboard', { p_month: month })
      if (error) throw error
      return data as DashboardPayload
    },
  })
}
