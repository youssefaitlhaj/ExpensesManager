# Expenger — Fun Spending, Savings Forecasting, Loans, What-If

## Context

Today the app tracks one pool of spending per month and recommends a save/fun split over what's left, but has no notion of "money set aside for fun is different from money I have to spend" and no way to look forward. Four related asks:

1. **Fun spending should be separate.** Expenses in fun-flagged categories should not count against the regular Spent/Remaining/burn-rate/budget numbers — they should be tracked against the existing Monthly Fun allowance instead.
2. **"At this pace, what will I have saved in X months?"** — a forward projection from the current savings balance.
3. **A loan/credit section** — a recurring monthly payment, with visibility into how it affects monthly expenses and the savings projection.
4. **A what-if sandbox** — adjust salary/expenses/save % and see the projected effect on savings, without touching real data.

These aren't independent features bolted together: #2, #3, and #4 all answer the same underlying question ("if my monthly numbers look like *this*, what will my savings be later?") and should share one projection engine rather than three separate implementations.

**Outcome:** fun spending genuinely separated from the core numbers; a savings projection chart on the Savings page; a Loans page that shows a recurring payment's effect on that projection; a Forecast sandbox that lets you try hypothetical numbers — all four sharing one `projectSavings` primitive.

## Design decisions

### Fun spending

- `categories` gains `is_fun boolean not null default false`. Any number of categories can be flagged — not a single designated category — so a household can mark both "Dining out" and "Entertainment" as fun money.
- The `month_dashboard` and `savings_balance` Postgres RPCs exclude fun-flagged categories' expenses from `spent_cents`, `fixed_cents`, `variable_cents`, the `categories` breakdown list, and savings accrual. Since `remaining_cents`, `save_cents`, and `fun_cents` (the recommended allowance) are all derived from `spent_cents`, excluding fun spending from `spent_cents` is sufficient — no separate split math is needed for this.
- `month_dashboard` gains two new fields: `fun_spent_cents` (actual spending in fun categories this month) and `fun_categories` (a breakdown array, same shape as `categories`, for fun-flagged categories only).
- **Dashboard**: a new "Fun spending" card, visually matching the existing `BudgetBars` treatment — a progress bar of `fun_spent_cents` against the `fun_cents` allowance, plus the fun-category breakdown beneath it (same list style as the category donut's table).
- **Categories page**: `CategoryForm` gains a "This is fun spending" checkbox, backed by `is_fun`.
- **Budgets page**: fun-flagged categories are excluded from the per-category budget list — their "budget" is the shared Monthly Fun allowance, not an individually set amount. Any pre-existing `budgets` row for a category later flagged fun is left in place (harmless, matches how archiving already works) but never shown.
- **Expenses page**: unaffected — fun-category expenses still appear in the expense list and the category filter normally. Only the aggregate stats change.
- **Burn rate**: `BurnRateCard`/`computeBurnRate` need no code changes — they already just consume `data.spent_cents`, which becomes essential-only automatically once the RPC excludes fun spending.

### Shared projection engine

```ts
// src/domain/projection.ts
export type ProjectionPoint = { month: number; balanceCents: number }

/** Linear projection: `months` points from month 1 to `months`, assuming a
 *  constant monthlySaveCents added each month on top of startCents. Pure,
 *  no I/O — the same function backs the savings chart, the loan-impact
 *  comparison, and the what-if sandbox. */
export function projectSavings(
  startCents: number,
  monthlySaveCents: number,
  months: number,
): ProjectionPoint[]
```

`month: 0` is implicitly `startCents` (charts add it as the first point); the function returns `months` points for `month: 1..months`, `balanceCents = startCents + monthlySaveCents * month`.

The `savings_balance` RPC gains `avg_monthly_save_cents`: `accrued_cents` divided by the count of distinct months that have a `monthly_salaries` row `<= p_month` (minimum 1, to avoid divide-by-zero on a brand-new household). This is "actual historical pace," not just the current month's allowance, which can be misleading early in a month before much has been spent.

### Savings page — Projection card

New card beneath the existing balance card: a months slider (1–60, default 12), a Recharts `LineChart` plotting `projectSavings(total_cents, avg_monthly_save_cents, months)`, and a headline count-up figure "In {months} months: {formatted balance}". Recomputes live as the slider moves; nothing is persisted.

### Loans

- `recurring_rules` gains `is_loan boolean not null default false`. A loan is modeled as nothing more than a flagged recurring expense — no amortization, no principal/interest tracking (explicitly out of scope, per the "simple recurring payment" decision). Once materialized, it already reduces `spent_cents`, burn rate, and savings accrual through the existing recurring-expense machinery; no new calculation path is needed for that part.
- New **Loans** page (`/loans`), added to the nav (`AppShell`'s `NAV` array, both desktop sidebar and mobile sections menu).
  - Lists loan-flagged rules — same list treatment as the Recurring page (`Card variant="flush"`, `RowAction` Edit/Delete). `RecurringForm` itself gains the `is_loan` checkbox (one form, shared by both pages); the Loans page passes an `isLoan` default of `true` when creating, and its list is `useRecurringRules()` filtered client-side to `is_loan`. No separate `LoanForm` or `useLoans` hook — a second query hook would just be the same rows filtered twice.
  - Shows the total active monthly loan payment (sum of `amount_cents` for active, in-range loan rules).
  - Shows an **impact** line: "Without this loan, in {months} months you'd have {$X} more saved" — computed by calling `projectSavings` twice with the Savings page's `avg_monthly_save_cents` and `avg_monthly_save_cents + totalMonthlyLoanCents`, at a fixed 12-month horizon, and diffing the two `balanceCents` results at that horizon.
  - Empty state ("No loans yet") matching the Recurring page's pattern.

### Forecast (what-if sandbox)

- New **Forecast** page (`/forecast`), added to the nav.
- Pure client-side state, nothing persisted, no schema or RPC involvement: inputs for salary, monthly essential expenses, save percent (defaulting to the household's current effective salary, an editable expenses figure, and current `save_percent`), and a months slider (1–60).
- Runs `splitRemaining(salaryCents, essentialExpensesCents, savePercent)` to get a hypothetical `saveCents`, feeds it into `projectSavings(realTotalCents, hypotheticalSaveCents, months)`, and renders it as a second line on the same chart shape as the Savings page's projection, alongside the real current-pace line (`projectSavings(realTotalCents, avg_monthly_save_cents, months)`) for comparison.
- No "Reset" is needed since nothing is ever saved — navigating away discards the sandbox state.

## Data model changes

```sql
-- categories
alter table categories add column is_fun boolean not null default false;

-- recurring_rules
alter table recurring_rules add column is_loan boolean not null default false;
```

`month_dashboard(p_month)` and `savings_balance(p_month)` are modified (not replaced) to filter on `is_fun`, and `month_dashboard` gains `fun_spent_cents` and `fun_categories`. `savings_balance` gains `avg_monthly_save_cents`.

## Error handling

No new error states beyond what the existing pattern already covers: Loans and Forecast follow the same loading/error branches as Recurring/Savings (`PageSkeleton`, `role="alert"` on query failure). The Forecast page has no query at all for its hypothetical inputs (pure client state) but still needs the real `savings_balance` query for its "real pace" comparison line, so it gets the same loading/error branch.

## Testing

Per standing project policy: no new automated test suites. Existing tests are updated where behavior changes:
- `supabase/tests/dashboard_test.sql` — assert fun-category spending is excluded from `spent_cents`/`fixed_cents`/`variable_cents`/`categories`, and that `fun_spent_cents`/`fun_categories` are correct.
- `supabase/tests/savings_test.sql` — assert fun exclusion from accrual and correct `avg_monthly_save_cents`.
- `SummaryCard.test.tsx`, `BudgetBars.test.tsx`, `CategoryDonut.test.tsx` (if present) — update fixtures/assertions for the new fun-exclusion behavior.
- `CategoryForm` and `RecurringForm`/`LoanForm` tests — cover the new toggles.
- New pure-function tests for `projectSavings` are warranted the same way `budgetStatus`/`burnRate` already have dedicated logic tests in this codebase — this is a calculation the whole feature leans on, not a new "suite."

## Critical files

- `supabase/migrations/0011_fun_and_loans.sql` (new) — schema + RPC changes
- `src/domain/projection.ts` (new) — `projectSavings`
- `src/features/dashboard/FunSpendingCard.tsx` (new), `DashboardPage.tsx`, `useMonthDashboard.ts`, `src/lib/types.ts` (`DashboardPayload`)
- `src/features/categories/CategoryForm.tsx`, `useCategories.ts`
- `src/features/budgets/BudgetsPage.tsx` (fun exclusion)
- `src/features/savings/SavingsPage.tsx`, `useSavingsBalance.ts` (projection card)
- `src/features/loans/LoansPage.tsx` (new); `src/features/recurring/RecurringForm.tsx` (gains `is_loan` checkbox, now shared by both pages)
- `src/features/forecast/ForecastPage.tsx` (new)
- `src/components/AppShell.tsx` (two new nav entries, desktop + mobile)
- `src/App.tsx` (two new routes)

## Build order

1. **Fun spending** — foundational; every other number the dashboard shows is downstream of `spent_cents`, so this goes first and is independently shippable.
2. **Projection engine** — `projectSavings`, `avg_monthly_save_cents`, Savings page projection card. Independently shippable; Loans and Forecast both depend on it.
3. **Loans** — depends on (2) for the impact comparison.
4. **Forecast** — depends on (2) for the comparison line; otherwise independent of (3).
