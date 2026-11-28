export type Category = {
  id: string
  household_id: string
  name: string
  color: string
  icon: string | null
  archived_at: string | null
  is_fun: boolean
}

export type HouseholdSettings = {
  household_id: string
  currency: string
  locale: string
  save_percent: number
  salary_recurring: boolean
}

export type MonthlySalary = {
  id: string
  household_id: string
  month: string
  amount_cents: number
}

export type RepeatUnit = 'day' | 'week' | 'month' | 'year'

export type RecurringRule = {
  id: string
  household_id: string
  category_id: string
  label: string
  amount_cents: number
  /** Derived from start_date by the database; kept for older readers. */
  day_of_month: number
  /** Derived from start_date by the database; kept for older readers. */
  start_month: string
  end_month: string | null
  /** Charges every `repeat_every` of these, counted from `start_date`. */
  repeat_unit: RepeatUnit
  repeat_every: number
  /** ISO date of the first charge; it also fixes the schedule's phase. */
  start_date: string
  is_active: boolean
  is_loan: boolean
  /** Which bank account the charge comes out of; shown on the Recurring page only. */
  bank: string | null
}

export type Budget = {
  id: string
  household_id: string
  category_id: string
  month: string
  amount_cents: number
}

export type Expense = {
  id: string
  household_id: string
  category_id: string
  amount_cents: number
  occurred_on: string
  /** Short caption ("Coffee"); what the expenses donut slices by. */
  label: string | null
  /** Long-form description, edited in its own dialog. */
  note: string | null
  recurring_rule_id: string | null
  created_at: string
}

export type ExpenseWithCategory = Expense & {
  category: Pick<Category, 'id' | 'name' | 'color'> | null
}

export type DashboardCategory = {
  category_id: string
  name: string
  color: string
  spent_cents: number
  budget_cents: number | null
}

export type DashboardPayload = {
  month: string
  currency: string
  locale: string
  salary_cents: number
  spent_cents: number
  fixed_cents: number
  variable_cents: number
  fun_spent_cents: number
  save_percent: number
  remaining_cents: number
  save_cents: number
  fun_cents: number
  fun_budget_cents: number | null
  categories: DashboardCategory[]
  fun_categories: DashboardCategory[]
}

export type SavingsEntry = {
  id: string
  household_id: string
  occurred_on: string
  amount_cents: number
  note: string | null
  created_at: string
}

/**
 * A one-off spending goal tracked on its own ledger, deliberately independent
 * of the monthly budget: project spending never reaches `expenses`, so no
 * dashboard, savings, or forecast figure includes it.
 */
export type Project = {
  id: string
  household_id: string
  name: string
  /** null means no target: the project shows a running total only. */
  target_cents: number | null
  /** The project's own currency; null means the household's. Never converted. */
  currency: string | null
  started_on: string
  note: string | null
  created_at: string
}

export type ProjectExpense = {
  id: string
  household_id: string
  project_id: string
  label: string
  amount_cents: number
  occurred_on: string
  note: string | null
  created_at: string
}

export type SavingsBalance = {
  month: string
  accrued_cents: number
  manual_cents: number
  total_cents: number
  current_month_cents: number
  avg_monthly_save_cents: number
}

/** Money lent to or borrowed from a person. Its own ledger: never part of budgets, charts or statistics. */
export type Debt = {
  id: string
  household_id: string
  /** 'lent': they owe the household. 'borrowed': the household owes them. */
  direction: 'lent' | 'borrowed'
  person: string
  /** Minor units of `currency`. */
  amount_cents: number
  currency: string
  occurred_on: string
  note: string | null
  created_at: string
}

export type DebtRepayment = {
  id: string
  household_id: string
  debt_id: string
  amount_cents: number
  occurred_on: string
  created_at: string
}

export type DebtWithRepayments = Debt & { debt_repayments: DebtRepayment[] }
