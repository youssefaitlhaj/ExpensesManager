import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MonthKey } from '@/lib/dates'
import type { SavingsBalance } from '@/lib/types'

export const savingsBalanceKey = (month: MonthKey) => ['savings-balance', month] as const

export function useSavingsBalance(month: MonthKey) {
  return useQuery({
    queryKey: savingsBalanceKey(month),
    queryFn: async (): Promise<SavingsBalance> => {
      const { data, error } = await supabase.rpc('savings_balance', { p_month: month })
      if (error) throw error
      return data as SavingsBalance
    },
  })
}
