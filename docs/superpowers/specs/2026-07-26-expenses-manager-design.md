# ExpensesManager — Design Spec

Date: 2026-07-26
Status: Approved

## Problem

Track monthly personal finances in one place: record a monthly salary, log expenses against
user-defined categories, and open to a dashboard that shows where the money went and whether
the current month is on track. The app must install to a phone home screen and load instantly.

## Decisions

| Area | Decision |
|---|---|
| Data storage | Cloud-synced backend |
| Backend | Supabase — Postgres, Auth, Row Level Security |
| Users | Single user; `household_id` present from day one so sharing needs no migration |
| Beyond one-off expenses | Recurring/fixed expenses, per-category budgets, save/fun split |
| Income | One salary figure per month |
| Frontend | React + Vite + TypeScript |
| Offline | Installable, cached shell, last-loaded data readable offline; writes need connectivity |
| Dashboard v1 | Month summary with burn rate; category donut with budget bars; savings balance |
| Currency | Single currency, calendar months |

## The savings model

What is left of the salary each month is split into two buckets by a single configurable
percentage (default 60% save / 40% fun):

```
remaining      = salary − spent
monthly saving = remaining × save_percent%
monthly fun    = remaining − monthly saving
```

Both figures are **live recommendations, not fixed budgets**. Spending reduces `remaining`, so
both buckets shrink as the month goes on — the split is self-correcting and always describes how
to allocate the money that is actually left. "Safe to spend per day" is therefore
`monthly fun ÷ days remaining`: what you can spend today without eating into the save bucket.

A **savings balance** accumulates across months:

```
balance(month M) = Σ monthly saving for every month ≤ M that has a salary
                 + Σ manual savings entries dated ≤ the end of M
```

Manual entries record money saved from other sources — a bonus, a gift, a transfer in — and may
be negative to record a withdrawal. The balance is always computed, never stored, so correcting a
six-month-old expense flows through to today's balance with no reconciliation step. The current
month's contribution is provisional and is labelled as such, since it shrinks with every
further expense.

### Out of scope for v1

Month-over-month trend charts, auto-generated insights, multi-currency, offline write queue,
household invites, multiple income sources. The schema supports all of these without change.

## Architecture

A login-gated single-page app talking directly to Supabase. No custom API server: Row Level
Security enforces per-row authorization in the database, and dashboard aggregation lives in SQL.

```
React SPA (Vite, TypeScript)
  ├── @supabase/supabase-js  → Auth, PostgREST, RPC
  ├── TanStack Query          → server state, caching, invalidation
  ├── React Router            → /, /expenses, /categories, /budgets, /recurring, /settings
  ├── Recharts                → donut, budget bars
  ├── react-hook-form + zod   → forms and validation
  └── vite-plugin-pwa         → manifest, service worker, install prompt
        ↓
Supabase Postgres
  ├── RLS on every table, scoped through household_members
  ├── RPC month_dashboard(p_month)                → whole dashboard in one round trip
  └── RPC ensure_recurring_materialized(p_month)  → idempotent expense generation
```

Money is stored as integer minor units (`bigint` cents) everywhere. Never floats. One module,
`src/lib/money.ts`, owns parsing, arithmetic, and formatting.

## Data model

Every table carries `household_id uuid not null` guarded by an RLS policy of the form:

```sql
household_id in (select household_id from household_members where user_id = auth.uid())
```

- **`households`** — `id`, `name`, `created_at`
- **`household_members`** — `household_id`, `user_id`, `role`; primary key `(household_id, user_id)`
- **`household_settings`** — `household_id` PK, `currency` (ISO 4217), `locale`,
  `save_percent` (0–100, default 60)
- **`categories`** — `id`, `household_id`, `name`, `color`, `icon`, `archived_at`;
  unique on `(household_id, lower(name))` where `archived_at is null`.
  Archiving is a soft delete so historical expenses keep their category.
- **`monthly_salaries`** — `id`, `household_id`, `month` (`date`, always day 1), `amount_cents`;
  unique `(household_id, month)`
- **`recurring_rules`** — `id`, `household_id`, `category_id`, `label`, `amount_cents`,
  `day_of_month` (1–28), `start_month`, `end_month` nullable, `is_active`
- **`budgets`** — `id`, `household_id`, `category_id`, `month`, `amount_cents`;
  unique `(household_id, category_id, month)`
- **`expenses`** — `id`, `household_id`, `category_id`, `amount_cents`, `occurred_on` (`date`),
  `note`, `recurring_rule_id` nullable, `created_by`, `created_at`; partial unique index on
  `(recurring_rule_id, date_trunc('month', occurred_on))` where `recurring_rule_id is not null`
- **`savings_entries`** — `id`, `household_id`, `occurred_on` (`date`), `amount_cents` (signed,
  non-zero: positive is money put aside from another source, negative is a withdrawal), `note`,
  `created_by`, `created_at`

`day_of_month` is capped at 28 so every rule lands in every month without clamping logic.

A trigger on `auth.users` insert creates a household, a membership, default settings, and starter
categories (Groceries, Rent, Transport, Utilities, Dining, Health, Shopping, Other), so the app is
never empty on first login.

### Recurring expenses

`ensure_recurring_materialized(p_month date)` is a `security definer` function that inserts one
expense per active rule covering that month, `on conflict do nothing`. The partial unique index is
what makes this idempotent — reloading a month cannot duplicate rent. The client calls it once per
month-view load, before fetching the dashboard.

Materialized rows are ordinary expenses: individually editable and deletable, so a month where rent
changed is a simple edit. Deleting a rule leaves already-generated expenses untouched.

### Dashboard queries

`month_dashboard(p_month date)` returns one JSON payload: salary, total spent, fixed versus variable
split, `save_percent`, the derived `remaining_cents` / `save_cents` / `fun_cents`, and a per-category
array of `{category, spent_cents, budget_cents}`. One round trip; no client-side aggregation over
raw rows.

`savings_balance(p_month date)` returns the cumulative balance as of that month, broken into
`accrued_cents` (the sum of monthly savings from every month with a salary, up to and including the
given one), `manual_cents` (the sum of manual entries), `total_cents`, and `current_month_cents`
(this month's provisional contribution, so the UI can label it as still moving).

## Dashboard

**Summary card** — Salary in, Spent, Remaining, then the split of what remains: **Monthly Saving**
and **Monthly Fun**. Both are labelled as recommendations, not caps.

**Pace block:**

- `daily burn = spent_so_far / days_elapsed`
- `safe to spend per day = monthly_fun / days_remaining` — spending this much a day leaves the save
  bucket untouched
- `projected total = daily burn × days_in_month`, flagged red when it exceeds the salary, meaning
  the month ends in the red

For past months the pace block shows final figures with no projection.

**Savings balance card** — the running total, split into accrued and manual, with this month's
provisional contribution shown separately and a link to add a manual entry.

**Category breakdown** — A donut of spend by category using each category's stored color, and below
it one progress bar per budgeted category showing spend against budget: amber past 80%, red past
100%. Categories with no budget appear in the donut and in an unbudgeted list, not as bars.

**Month switcher** in the header, defaulting to the current month.

A fresh account with no salary and no expenses shows a "Set your salary" call to action rather than
an empty chart.

## Screens

| Route | Purpose |
|---|---|
| `/` | Dashboard |
| `/expenses` | Month-scoped list grouped by day with a running total and category filter; add and edit through a bottom sheet. Fast entry: amount → category → date (defaults to today) → optional note |
| `/categories` | List, add, rename, recolor, archive |
| `/budgets` | Per-category monthly budgets, with copy-from-last-month |
| `/recurring` | Manage fixed expenses: label, amount, category, day, active |
| `/savings` | Savings balance with its running history; add, edit, delete manual entries |
| `/settings` | Salary per month, currency, save/fun split, sign-out, install hint |

Mobile-first: bottom tab bar on small screens, sidebar on desktop, floating "+" as the primary
action everywhere.

## File layout

```
src/
  lib/            supabase.ts, money.ts, dates.ts, queryClient.ts
  features/
    auth/         AuthProvider, LoginPage, RequireAuth
    dashboard/    DashboardPage, SummaryCard, BurnRate, CategoryDonut, BudgetBars,
                  SavingsBalanceCard, useMonthDashboard, useSavingsBalance
    expenses/     ExpensesPage, ExpenseList, ExpenseForm, useExpenses
    categories/   CategoriesPage, CategoryForm, useCategories
    budgets/      BudgetsPage, useBudgets
    recurring/    RecurringPage, RecurringForm, useRecurringRules
    savings/      SavingsPage, SavingsEntryForm, useSavingsEntries
    settings/     SettingsPage, useSettings
  components/     UI primitives — Button, Input, Sheet, Money, EmptyState
  domain/         pure calculations — burnRate.ts, savings.ts, budgetStatus.ts
supabase/migrations/   numbered SQL migrations
```

`src/domain/` holds pure functions with no React and no network, so the money-critical logic is
testable in isolation. Each feature folder owns its own queries and components, and nothing outside
a feature imports its internals.

## Error handling

Errors are surfaced inline rather than through toasts: a failed query renders an error message in
place of its section, and a failed mutation renders a `role="alert"` message inside the form that
produced it, leaving the entered values intact. This puts the message where the user is already
looking and needs no global notification layer.

When `navigator.onLine` is false a banner appears in the app shell, and the entry sheet warns that
saving will fail until the connection returns.

## Testing

Test-driven: a failing test precedes each unit of behavior.

- **Vitest** for `src/domain/` (burn rate, projections, the save/fun split including rounding so the
  two buckets always sum to the remainder, budget thresholds) and `src/lib/money.ts` (parse, format,
  rounding, minor-unit edge cases).
- **React Testing Library** for the expense form, category form, savings entry form, and dashboard
  empty and populated states, with the Supabase client mocked.
- **SQL tests** against a local `supabase start`: RLS denies cross-household reads and writes,
  `ensure_recurring_materialized` is idempotent across repeated calls for the same month, and
  `savings_balance` accrues correctly across months and reflects manual entries.
- **A cross-language test** asserting the SQL and TypeScript save/fun split agree on the same inputs,
  since the formula is deliberately implemented in both.
- **Manual smoke** on a real device: installs to home screen, shell loads offline.

## Milestones

1. Scaffold — Vite, React, TypeScript, Tailwind, Router, TanStack Query, env config, README
2. Supabase schema — tables, RLS, new-user trigger, seed categories, SQL tests
3. Auth — login, `RequireAuth`, session persistence, sign-out
4. Categories — full CRUD, the first end-to-end vertical slice
5. Salary and settings — currency, save/fun split, per-month salary
6. Expenses — list, fast entry, edit, delete, month scoping
7. Recurring rules — CRUD plus `ensure_recurring_materialized` wired into month load
8. Budgets — per-category monthly budgets, copy from last month
9. Savings — manual entries CRUD and the `savings_balance` RPC
10. Dashboard — `month_dashboard` RPC, summary with the split, pace, donut, budget bars,
    savings balance card, empty states
11. PWA — manifest, icons, service worker, runtime caching, offline banner, install prompt
12. Polish and deploy — responsive pass, chart accessibility, deploy

Each milestone ends with its tests passing before the next begins.

## Verification

- `npm run test` — Vitest suite green
- `supabase db reset && npm run test:db` — schema applies cleanly, RLS and idempotency tests pass
- `npm run dev` — sign up, confirm default categories, set salary, add a recurring rent rule, open
  the current month, confirm rent appears exactly once and still once after reload, add expenses,
  set a budget, confirm dashboard totals, the save/fun split, pace, donut, and an over-budget bar;
  add a manual savings entry and confirm the balance moves by exactly that amount
- `npm run build && npm run preview` — Lighthouse PWA audit passes; install on a phone; in airplane
  mode the shell and last-loaded month still render
