// Importing a feature's hooks is what registers its writes, and a write that
// is not registered before the stored cache is restored cannot be resumed --
// it is dropped, silently, along with whatever the user typed offline. So the
// modules are imported here for their side effect, eagerly, rather than left
// to whenever a route happens to pull them in.
import '@/features/budgets/useBudgets'
import '@/features/budgets/useFunBudget'
import '@/features/categories/useCategories'
import '@/features/debts/useDebts'
import '@/features/expenses/useExpenses'
import '@/features/projects/useProjectExpenses'
import '@/features/projects/useProjects'
import '@/features/recurring/useRecurringRules'
import '@/features/savings/useSavingsEntries'
import '@/features/settings/useHouseholdImport'
import '@/features/settings/useSalary'
import '@/features/settings/useSettings'

export { registerMutationDefaults } from '@/lib/offlineMutations'
