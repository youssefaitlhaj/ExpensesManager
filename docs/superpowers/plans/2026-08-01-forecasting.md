# Fun Spending, Savings Forecasting, Loans, and What-If — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate fun spending from the core budget numbers, add a savings projection chart, add a Loans page that shows a recurring payment's effect on that projection, and add a Forecast sandbox for hypothetical numbers — built around one shared `projectSavings` primitive.

**Architecture:** A new `is_fun` flag on categories is excluded at the Postgres RPC layer (`month_dashboard`, `savings_balance`) so every downstream figure (spent, remaining, burn rate, budgets, accrual) is essential-only with no client-side math duplicated. A new pure function `projectSavings` (linear balance projection) is the single engine behind the Savings page's projection chart, the new Loans page's impact comparison, and the new Forecast sandbox. Loans are recurring expenses with an `is_loan` organizational flag — no new calculation path, since a materialized loan expense already flows through the existing spend/accrual machinery.

**Tech Stack:** React 19 + TypeScript, TanStack Query, Supabase (Postgres RPC + RLS), Recharts (LineChart, already a dependency), Tailwind.

## Global Constraints

- Money is integer cents everywhere; money inputs use the existing `Input`/`Select` components and `parseAmount`/`formatMoney` from `src/lib/money.ts` except where noted otherwise.
- No new automated test suites. Existing pgTAP (`supabase/tests/`) and vitest suites are updated where behavior changes; the one exception is pure-function tests for `projectSavings`, which follow the existing precedent set by `src/domain/budgetStatus.test.ts` and `src/domain/burnRate.test.ts` (dedicated tests for new domain-logic functions, not a "suite").
- **Never run `supabase db reset`, `npm run test:db` / `npx supabase test db`, `supabase start`, or any command that resets or re-seeds the local Supabase database.** A prior incident in this project destroyed the user's real locally-entered data this way. Verify the pgTAP assertions in this plan by reading the SQL and the hand-computed arithmetic given inline — do not execute them against a live database. If you believe live verification is truly necessary, stop and ask the human first.
- `npx tsc -b` is the only reliable typecheck in this repo (the root `tsconfig.json` is a project-references shell with `"files": []`; `npx tsc --noEmit` is a false negative). Run it, and `npm run test`, after every task.
- Loans are modeled as a flagged recurring expense only — no amortization, principal, or interest tracking.
- The Forecast page is pure client state — nothing it does is persisted, and it needs no new schema or RPC.
- Follow existing page conventions exactly: loading → `<PageSkeleton rows={N} />`, query error → `<p role="alert" className="text-bad">...</p>`, page chrome via `PageHeader`, list containers via `Card variant="flush"` + `RowAction`, forms via `Input`/`Select`/`Button`.

---

### Task 1: Database migration — `is_fun`, `is_loan`, fun-aware RPCs, `avg_monthly_save_cents`

**Files:**
- Create: `supabase/migrations/0011_fun_and_loans.sql`
- Modify: `supabase/tests/dashboard_test.sql`
- Modify: `supabase/tests/savings_test.sql`

**Interfaces:**
- Produces: `categories.is_fun boolean not null default false`; `recurring_rules.is_loan boolean not null default false`; `month_dashboard(p_month)` gains `fun_spent_cents` (bigint) and `fun_categories` (jsonb array, same shape as `categories`: `category_id, name, color, spent_cents, budget_cents` — `budget_cents` always `null` for fun categories); `savings_balance(p_month)` gains `avg_monthly_save_cents` (bigint, floor-divided).

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/0011_fun_and_loans.sql`:

```sql
-- Fun spending is tracked separately from the core budget/spend numbers: any
-- category flagged is_fun has its expenses excluded from spent_cents,
-- fixed_cents, variable_cents, the main category breakdown, and savings
-- accrual, and counted instead against the existing Monthly Fun allowance
-- (fun_cents, already computed via split_remaining). A loan is nothing more
-- than a recurring expense with an organizational flag -- it already reduces
-- spent_cents/accrual through the existing recurring-expense machinery once
-- materialized, so is_loan needs no function changes, only the column.

alter table categories
  add column is_fun boolean not null default false;

alter table recurring_rules
  add column is_loan boolean not null default false;

-- Re-created on top of 0007_salary_recurring.sql: adds the is_fun exclusion
-- (via a join to categories in month_expenses, and a `not is_fun` filter on
-- both the totals and the per-category CTE) and two new fields --
-- fun_spent_cents and fun_categories, the fun-side mirror of spent_cents and
-- categories. Everything else -- effective_salary_for_month, the
-- deterministic household lookup, split_remaining -- is unchanged from that
-- revision.
create or replace function public.month_dashboard(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  hid uuid;
  result jsonb;
begin
  select household_id into hid from household_members
  where user_id = auth.uid()
  order by household_id
  limit 1;
  if hid is null then
    return null;
  end if;

  with settings as (
    select currency, locale, save_percent
    from household_settings where household_id = hid
  ),
  salary as (
    select coalesce(
      ((public.effective_salary_for_month(p_month)) ->> 'amount_cents')::bigint,
      0
    ) as amount_cents
  ),
  month_expenses as (
    select e.category_id, e.amount_cents, e.recurring_rule_id, c.is_fun
    from expenses e
    join categories c on c.id = e.category_id
    where e.household_id = hid
      and e.occurred_on >= month_start
      and e.occurred_on < month_end
  ),
  totals as (
    select
      coalesce(sum(amount_cents) filter (where not is_fun), 0) as spent_cents,
      coalesce(sum(amount_cents) filter (where not is_fun and recurring_rule_id is not null), 0) as fixed_cents,
      coalesce(sum(amount_cents) filter (where not is_fun and recurring_rule_id is null), 0) as variable_cents,
      coalesce(sum(amount_cents) filter (where is_fun), 0) as fun_spent_cents
    from month_expenses
  ),
  per_category as (
    select
      c.id,
      c.name,
      c.color,
      coalesce(sum(e.amount_cents), 0) as spent_cents,
      (select b.amount_cents from budgets b
       where b.household_id = hid and b.category_id = c.id and b.month = month_start) as budget_cents
    from categories c
    left join month_expenses e on e.category_id = c.id
    where c.household_id = hid
      and c.archived_at is null
      and not c.is_fun
    group by c.id, c.name, c.color
    -- Categories with no spend and no budget are noise on the dashboard.
    having coalesce(sum(e.amount_cents), 0) > 0
        or exists (select 1 from budgets b
                   where b.household_id = hid and b.category_id = c.id and b.month = month_start)
    order by spent_cents desc, c.name
  ),
  fun_category as (
    select
      c.id,
      c.name,
      c.color,
      coalesce(sum(e.amount_cents), 0) as spent_cents
    from categories c
    left join month_expenses e on e.category_id = c.id
    where c.household_id = hid
      and c.archived_at is null
      and c.is_fun
    group by c.id, c.name, c.color
    having coalesce(sum(e.amount_cents), 0) > 0
    order by spent_cents desc, c.name
  )
  select jsonb_build_object(
    'month', month_start,
    'currency', s.currency,
    'locale', s.locale,
    'salary_cents', sal.amount_cents,
    'spent_cents', t.spent_cents,
    'fixed_cents', t.fixed_cents,
    'variable_cents', t.variable_cents,
    'fun_spent_cents', t.fun_spent_cents,
    'save_percent', s.save_percent,
    'remaining_cents', sal.amount_cents - t.spent_cents,
    'save_cents', (public.split_remaining(sal.amount_cents - t.spent_cents, s.save_percent) ->> 'save_cents')::bigint,
    'fun_cents', (public.split_remaining(sal.amount_cents - t.spent_cents, s.save_percent) ->> 'fun_cents')::bigint,
    'categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', pc.id,
        'name', pc.name,
        'color', pc.color,
        'spent_cents', pc.spent_cents,
        'budget_cents', pc.budget_cents
      )) from per_category pc),
      '[]'::jsonb
    ),
    'fun_categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', fc.id,
        'name', fc.name,
        'color', fc.color,
        'spent_cents', fc.spent_cents,
        'budget_cents', null
      )) from fun_category fc),
      '[]'::jsonb
    )
  )
  into result
  from settings s, salary sal, totals t;

  return result;
end;
$$;

-- Re-created on top of 0006_recurring_tombstones.sql: excludes is_fun-flagged
-- categories' expenses from the remaining_cents used for accrual (via a join
-- to categories in the correlated subquery), and adds avg_monthly_save_cents
-- -- accrued_cents divided by the number of months contributing to it, floor
-- rounded, with a minimum divisor of 1 so a brand-new household never divides
-- by zero. This is the "actual historical pace" the savings projection chart
-- runs forward, distinct from fun_cents (this month's live recommendation).
create or replace function public.savings_balance(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  month_end   date := (month_start + interval '1 month')::date;
  hid uuid;
  pct int;
  accrued bigint;
  manual bigint;
  this_month bigint;
  month_count int;
begin
  select household_id into hid from household_members
  where user_id = auth.uid()
  order by household_id
  limit 1;
  if hid is null then
    return null;
  end if;

  select save_percent into pct from household_settings where household_id = hid;

  with per_month as (
    select
      ms.month,
      ms.amount_cents
        - coalesce((
            select sum(e.amount_cents) from expenses e
            join categories c on c.id = e.category_id
            where e.household_id = hid
              and not c.is_fun
              and e.occurred_on >= ms.month
              and e.occurred_on < (ms.month + interval '1 month')::date
          ), 0) as remaining_cents
    from monthly_salaries ms
    where ms.household_id = hid
      and ms.month <= month_start
  )
  select
    coalesce(sum((public.split_remaining(remaining_cents, pct) ->> 'save_cents')::bigint), 0),
    coalesce(sum(case when month = month_start
                      then (public.split_remaining(remaining_cents, pct) ->> 'save_cents')::bigint
                      else 0 end), 0),
    count(*)
  into accrued, this_month, month_count
  from per_month;

  select coalesce(sum(amount_cents), 0) into manual
  from savings_entries
  where household_id = hid and occurred_on < month_end;

  return jsonb_build_object(
    'month', month_start,
    'accrued_cents', accrued,
    'manual_cents', manual,
    'total_cents', accrued + manual,
    'current_month_cents', this_month,
    'avg_monthly_save_cents', accrued / greatest(month_count, 1)
  );
end;
$$;
```

- [ ] **Step 2: Extend `supabase/tests/dashboard_test.sql`**

The existing file (`select plan(10)`) sets up: salary 500000 in July, a Rent recurring rule (150000, materializes as fixed spend), two Groceries expenses (30000 + 20000 = 50000 variable spend), and a 60000 budget on Groceries. None of these categories are flagged fun, so all 10 existing assertions are unaffected by Step 1's changes and need no edits.

Change `select plan(10);` to `select plan(16);`, then insert the following six assertions immediately before the final `select * from finish();` line:

```sql
select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_spent_cents')::bigint,
  0::bigint,
  'fun spending is zero when no categories are flagged fun'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'fun_categories'),
  0,
  'fun_categories is empty when no categories are flagged fun'
);

-- Flag Dining as fun spending and add an expense to it.
update categories set is_fun = true
where household_id = (
  select household_id from household_members
  where user_id = '11111111-1111-1111-1111-111111111111'
)
and name = 'Dining';

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 25000, '2026-07-15'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Dining'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'spent_cents')::bigint,
  200000::bigint,
  'excludes fun-category spending from spent_cents'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_spent_cents')::bigint,
  25000::bigint,
  'sums fun-category spending separately'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'categories'),
  2,
  'excludes fun categories from the category breakdown'
);

select is(
  (select (c ->> 'spent_cents')::bigint
   from jsonb_array_elements(public.month_dashboard('2026-07-01') -> 'fun_categories') c
   where c ->> 'name' = 'Dining'),
  25000::bigint,
  'lists fun-category spending in fun_categories'
);
```

- [ ] **Step 3: Extend `supabase/tests/savings_test.sql`**

The existing file (`select plan(8)`) sets up two months (June, July 2026) of 500000 salary each, then a 100000 Groceries expense in June, giving `accrued_cents('2026-07-01') = 540000` and `accrued_cents('2026-06-01') = 300000`. Change `select plan(8);` to `select plan(11);`, then append the following three assertions immediately before the final `select * from finish();` line:

```sql
select is(
  (public.savings_balance('2026-07-01') ->> 'avg_monthly_save_cents')::bigint,
  270000::bigint,
  'averages accrued savings over the months with a salary on record'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'avg_monthly_save_cents')::bigint,
  300000::bigint,
  'averages over a single month when only one salary exists'
);

-- Flag Dining as fun spending and add a June expense to it.
update categories set is_fun = true
where household_id = (
  select household_id from household_members
  where user_id = '11111111-1111-1111-1111-111111111111'
)
and name = 'Dining';

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 50000, '2026-06-10'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Dining'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  540000::bigint,
  'fun-category spending does not reduce accrued savings'
);
```

- [ ] **Step 4: Verify by reading, not running**

Per the Global Constraints, do not run `npx supabase test db` or reset the local database. Instead, re-read `0011_fun_and_loans.sql` against both test files and confirm by hand:
- `month_dashboard`'s `totals` CTE filters `not is_fun` for `spent_cents`/`fixed_cents`/`variable_cents` and `is_fun` for `fun_spent_cents` — matches the arithmetic above (200000 excludes the 25000 Dining expense; `fun_spent_cents` is exactly that 25000).
- `savings_balance`'s `per_month` CTE joins `categories` and filters `not c.is_fun` inside the correlated subquery — the June Dining expense (50000) is never subtracted from that month's salary, so June's `remaining_cents` stays 400000 (500000 salary − 100000 Groceries only) and `accrued_cents` for July stays 540000.
- `avg_monthly_save_cents` = `accrued / greatest(month_count, 1)`: at July, `month_count = 2` (June + July both have a `monthly_salaries` row ≤ July), so `540000 / 2 = 270000`; at June, `month_count = 1`, so `300000 / 1 = 300000`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0011_fun_and_loans.sql supabase/tests/dashboard_test.sql supabase/tests/savings_test.sql
git commit -m "feat(db): separate fun spending from core stats, add avg_monthly_save_cents"
```

---

### Task 2: Categories — the `is_fun` flag end to end

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/features/categories/useCategories.ts`
- Modify: `src/features/categories/CategoryForm.tsx`
- Modify: `src/features/categories/CategoryForm.test.tsx`
- Modify: `src/features/categories/CategoriesPage.test.tsx`

**Interfaces:**
- Consumes: none (Task 1's `categories.is_fun` column).
- Produces: `Category.is_fun: boolean`; `useCreateCategory`/`useUpdateCategory` inputs gain `is_fun: boolean`.

- [ ] **Step 1: Add `is_fun` to the `Category` type**

In `src/lib/types.ts`, change:

```ts
export type Category = {
  id: string
  household_id: string
  name: string
  color: string
  icon: string | null
  archived_at: string | null
}
```

to:

```ts
export type Category = {
  id: string
  household_id: string
  name: string
  color: string
  icon: string | null
  archived_at: string | null
  is_fun: boolean
}
```

- [ ] **Step 2: Thread `is_fun` through the category mutations**

In `src/features/categories/useCategories.ts`, change `useCreateCategory`:

```ts
export function useCreateCategory() {
  const client = useQueryClient()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { name: string; color: string; is_fun: boolean }) => {
      const { error } = await supabase
        .from('categories')
        .insert({ ...input, household_id: await getHouseholdId(client) })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

and `useUpdateCategory`:

```ts
export function useUpdateCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { id: string; name: string; color: string; is_fun: boolean }) => {
      const { id, ...changes } = input
      const { error } = await supabase.from('categories').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

- [ ] **Step 3: Add the checkbox to `CategoryForm`**

In `src/features/categories/CategoryForm.tsx`, add state:

```tsx
const [isFun, setIsFun] = useState(category?.is_fun ?? false)
```

(placed next to the existing `const [color, setColor] = useState(...)` line).

Change `onSubmit`:

```tsx
const onSubmit = async ({ name }: FormValues) => {
  setServerError(null)
  try {
    if (category) {
      await update.mutateAsync({ id: category.id, name: name.trim(), color, is_fun: isFun })
    } else {
      await create.mutateAsync({ name: name.trim(), color, is_fun: isFun })
    }
    onDone()
  } catch (err) {
    setServerError(
      mapDbError(err, { '23505': 'A category with that name already exists' }),
    )
  }
}
```

Add the checkbox in the JSX, immediately after the closing `</fieldset>` of the color picker and before the `serverError` block:

```tsx
<label className="flex items-center gap-2 text-sm">
  <input type="checkbox" checked={isFun} onChange={(e) => setIsFun(e.target.checked)} />
  This is fun spending
</label>
<p className="-mt-2 text-xs text-muted">
  Expenses in this category count against your Monthly Fun allowance instead of your
  regular budgets and spending totals.
</p>
```

- [ ] **Step 4: Update `CategoryForm.test.tsx`**

Replace the file with:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CategoryForm } from './CategoryForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useCategories', () => ({
  useCreateCategory: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateCategory: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

function renderForm(props: Parameters<typeof CategoryForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CategoryForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('CategoryForm', () => {
  it('creates a category with the entered name and color', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ onDone })

    await user.type(screen.getByLabelText('Name'), 'Coffee')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#1b2b4d', is_fun: false })
    expect(onDone).toHaveBeenCalled()
  })

  it('trims whitespace from the name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), '  Coffee  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#1b2b4d', is_fun: false })
  })

  it('rejects an empty name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a name')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('updates an existing category', async () => {
    const user = userEvent.setup()
    renderForm({
      category: {
        id: 'cat-1',
        household_id: 'h-1',
        name: 'Coffee',
        color: '#12a150',
        icon: null,
        archived_at: null,
        is_fun: false,
      },
      onDone: vi.fn(),
    })

    const name = screen.getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Cafe')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({ id: 'cat-1', name: 'Cafe', color: '#12a150', is_fun: false })
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('surfaces a duplicate-name error from the database', async () => {
    createMutate.mockRejectedValue({ code: '23505', message: 'duplicate key value' })
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Groceries')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('A category with that name already exists')
  })

  it('creates a category flagged as fun spending', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), 'Dining out')
    await user.click(screen.getByLabelText('This is fun spending'))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Dining out', color: '#1b2b4d', is_fun: true })
  })
})
```

- [ ] **Step 5: Update the `category()` fixture in `CategoriesPage.test.tsx`**

In `src/features/categories/CategoriesPage.test.tsx`, change:

```ts
function category(overrides: Partial<Category>): Category {
  return {
    id: 'cat-1',
    household_id: 'h-1',
    name: 'Groceries',
    color: '#12a150',
    icon: null,
    archived_at: null,
    ...overrides,
  }
}
```

to:

```ts
function category(overrides: Partial<Category>): Category {
  return {
    id: 'cat-1',
    household_id: 'h-1',
    name: 'Groceries',
    color: '#12a150',
    icon: null,
    archived_at: null,
    is_fun: false,
    ...overrides,
  }
}
```

- [ ] **Step 6: Typecheck and test**

```bash
npx tsc -b
npm run test
```

Expect: clean typecheck, all tests pass (236 or more — one new CategoryForm test added).

- [ ] **Step 7: Commit**

```bash
git add src/lib/types.ts src/features/categories/useCategories.ts src/features/categories/CategoryForm.tsx src/features/categories/CategoryForm.test.tsx src/features/categories/CategoriesPage.test.tsx
git commit -m "feat(categories): add the is_fun flag"
```

---

### Task 3: Dashboard — the Fun Spending card

**Files:**
- Modify: `src/lib/types.ts`
- Create: `src/features/dashboard/FunSpendingCard.tsx`
- Modify: `src/features/dashboard/DashboardPage.tsx`
- Modify: `src/features/dashboard/DashboardPage.test.tsx`
- Modify: `src/features/dashboard/SummaryCard.test.tsx`
- Modify: `src/features/dashboard/BudgetBars.test.tsx`

**Interfaces:**
- Consumes: `DashboardPayload` (existing, from `@/lib/types`); `Card`, `CardTitle` from `@/components/Card`; `Money` from `@/components/Money`; `budgetLevel`, `budgetPercent` from `@/domain/budgetStatus`.
- Produces: `DashboardPayload.fun_spent_cents: number`, `DashboardPayload.fun_categories: DashboardCategory[]`; `FunSpendingCard({ data: DashboardPayload })` component.

- [ ] **Step 1: Add the two new fields to `DashboardPayload`**

In `src/lib/types.ts`, change:

```ts
export type DashboardPayload = {
  month: string
  currency: string
  locale: string
  salary_cents: number
  spent_cents: number
  fixed_cents: number
  variable_cents: number
  save_percent: number
  remaining_cents: number
  save_cents: number
  fun_cents: number
  categories: DashboardCategory[]
}
```

to:

```ts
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
  categories: DashboardCategory[]
  fun_categories: DashboardCategory[]
}
```

- [ ] **Step 2: Create `FunSpendingCard.tsx`**

Create `src/features/dashboard/FunSpendingCard.tsx`:

```tsx
import { Money } from '@/components/Money'
import { Card, CardTitle } from '@/components/Card'
import { budgetLevel, budgetPercent } from '@/domain/budgetStatus'
import type { DashboardPayload } from '@/lib/types'

const BAR_COLOR = {
  ok: 'bg-good',
  warning: 'bg-warn',
  over: 'bg-bad',
  none: 'bg-slate-300',
} as const

/**
 * Fun spending is tracked against the Monthly Fun allowance (fun_cents,
 * already computed from the save/fun split), not a manually set budget --
 * fun-flagged categories never appear in BudgetBars, so this is the only
 * place their spending is visible in aggregate. Reuses budgetLevel/
 * budgetPercent (spend vs. a cap) since the allowance plays exactly that
 * role here.
 */
export function FunSpendingCard({ data }: { data: DashboardPayload }) {
  const { currency, locale, fun_spent_cents: spent, fun_cents: allowance } = data
  const level = budgetLevel(spent, allowance)
  const pct = Math.round(budgetPercent(spent, allowance))

  return (
    <Card stagger={6}>
      <CardTitle>Fun spending</CardTitle>

      <div className="flex flex-col gap-1">
        <div className="flex justify-between text-sm">
          <span>This month</span>
          <span className="tabular-nums text-muted">
            <Money cents={spent} currency={currency} locale={locale} />
            {' / '}
            <Money cents={allowance} currency={currency} locale={locale} />
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Fun spending usage"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          data-level={level}
          className="h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[level]}`}
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
      </div>

      {data.fun_categories.length > 0 ? (
        <ul className="flex flex-col gap-1.5 border-t border-slate-100 pt-3 text-sm">
          {data.fun_categories.map((category) => (
            <li key={category.category_id} className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                {category.name}
              </span>
              <Money
                cents={category.spent_cents}
                currency={currency}
                locale={locale}
                className="tabular-nums text-muted"
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-slate-100 pt-3 text-xs text-muted">
          No fun spending recorded this month.
        </p>
      )}
    </Card>
  )
}
```

- [ ] **Step 3: Wire it into `DashboardPage.tsx`**

In `src/features/dashboard/DashboardPage.tsx`, add the import:

```tsx
import { FunSpendingCard } from './FunSpendingCard'
```

and add the card after `<BudgetBars data={data} />`:

```tsx
      <SummaryCard data={data} />
      <BurnRateCard data={data} />
      <SavingsBalanceCard month={month} currency={data.currency} locale={data.locale} />
      <CategoryDonut data={data} />
      <BudgetBars data={data} />
      <FunSpendingCard data={data} />
```

- [ ] **Step 4: Update the three dashboard test fixtures**

In `src/features/dashboard/SummaryCard.test.tsx`, change the `data` fixture:

```ts
const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 200000,
  fixed_cents: 150000,
  variable_cents: 50000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 300000,
  save_cents: 180000,
  fun_cents: 120000,
  categories: [],
  fun_categories: [],
}
```

In `src/features/dashboard/BudgetBars.test.tsx`, change the `data` fixture the same way (add `fun_spent_cents: 0,` after `variable_cents: 100000,` and `fun_categories: [],` after the closing `]` of `categories`):

```ts
const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 100000,
  fixed_cents: 0,
  variable_cents: 100000,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 400000,
  save_cents: 240000,
  fun_cents: 160000,
  categories: [
    { category_id: 'c1', name: 'Groceries', color: '#12a150', spent_cents: 30000, budget_cents: 40000 },
    { category_id: 'c2', name: 'Dining', color: '#d98b0b', spent_cents: 36000, budget_cents: 40000 },
    { category_id: 'c3', name: 'Rent', color: '#3b6ef6', spent_cents: 50000, budget_cents: 40000 },
    { category_id: 'c4', name: 'Health', color: '#d4344a', spent_cents: 10000, budget_cents: null },
  ],
  fun_categories: [],
}
```

In `src/features/dashboard/DashboardPage.test.tsx`, change both fixtures:

```ts
const empty: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 0,
  spent_cents: 0,
  fixed_cents: 0,
  variable_cents: 0,
  fun_spent_cents: 0,
  save_percent: 60,
  remaining_cents: 0,
  save_cents: 0,
  fun_cents: 0,
  categories: [],
  fun_categories: [],
}

const populated: DashboardPayload = {
  ...empty,
  salary_cents: 500000,
  spent_cents: 120000,
  fixed_cents: 80000,
  variable_cents: 40000,
  fun_spent_cents: 15000,
  remaining_cents: 380000,
  save_cents: 228000,
  fun_cents: 152000,
  categories: [
    { category_id: 'c1', name: 'Groceries', color: '#12a150', spent_cents: 40000, budget_cents: 50000 },
  ],
  fun_categories: [
    { category_id: 'c2', name: 'Dining', color: '#d98b0b', spent_cents: 15000, budget_cents: null },
  ],
}
```

Add one new test in the `describe('DashboardPage', ...)` block, after the "renders the savings balance once there is data" test:

```tsx
  it('renders the fun spending card once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByText('Fun spending')).toBeInTheDocument()
    expect(screen.getByText('Dining')).toBeInTheDocument()
  })
```

- [ ] **Step 5: Typecheck and test**

```bash
npx tsc -b
npm run test
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/types.ts src/features/dashboard/FunSpendingCard.tsx src/features/dashboard/DashboardPage.tsx src/features/dashboard/DashboardPage.test.tsx src/features/dashboard/SummaryCard.test.tsx src/features/dashboard/BudgetBars.test.tsx
git commit -m "feat(dashboard): add the Fun Spending card"
```

---

### Task 4: Budgets — exclude fun-flagged categories

**Files:**
- Modify: `src/features/budgets/BudgetsPage.tsx`
- Modify: `src/features/budgets/BudgetsPage.test.tsx`

**Interfaces:**
- Consumes: `Category.is_fun` (Task 2).

- [ ] **Step 1: Replace `BudgetsPage.tsx`**

Fun-flagged categories are budgeted collectively by the Monthly Fun allowance shown on the dashboard, not by an individually set amount here. Replace the full file:

```tsx
import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Card } from '@/components/Card'
import { parseAmount, sumCents } from '@/lib/money'
import { addMonths, monthLabel } from '@/lib/dates'
import { mapDbError } from '@/lib/dbError'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import { useBudgets, useSetBudget, useCopyBudgets } from './useBudgets'

export function BudgetsPage() {
  const { month } = useMonthParam()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const { data: budgets, isLoading, error } = useBudgets(month)
  const setBudget = useSetBudget()
  const copyBudgets = useCopyBudgets()

  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)

  // Fun-flagged categories are budgeted collectively by the Monthly Fun
  // allowance shown on the dashboard, not by an amount set here per category.
  const budgetableCategories = categories?.filter((c) => !c.is_fun) ?? []

  // Effect deps must be primitives, not the raw arrays: useBudgets/useCategories
  // can return a fresh array reference on every render (e.g. under test mocks,
  // or a query that revalidates without changing content), and depending on
  // those references directly would re-run this effect — and therefore
  // setDrafts — on every single render, looping forever.
  const budgetsSignature = budgets
    ? budgets.map((b) => `${b.category_id}:${b.amount_cents}`).join(',')
    : ''
  const categoriesSignature = budgetableCategories.map((c) => c.id).join(',')

  useEffect(() => {
    if (!budgets || !categories) return
    const next: Record<string, string> = {}
    for (const category of budgetableCategories) {
      const existing = budgets.find((b) => b.category_id === category.id)
      next[category.id] = existing ? (existing.amount_cents / 100).toFixed(2) : ''
    }
    setDrafts(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, budgetsSignature, categoriesSignature])

  if (isLoading || !settings || !categories) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load budgets.</p>

  const previous = addMonths(month, -1)

  // Archiving a category hides it from this list (it comes from useCategories,
  // which filters to live categories) but does not delete its budget row —
  // there is no "unarchive" yet, so the row is left in place rather than
  // destroyed in case that changes. Excluding fun categories the same way
  // covers a category flagged fun after already having a budget row: the row
  // is left in place but never shown or totaled.
  const budgetableCategoryIds = new Set(budgetableCategories.map((c) => c.id))
  const visibleBudgets = (budgets ?? []).filter((b) => budgetableCategoryIds.has(b.category_id))

  // Budgets save on blur so a whole month can be filled in without hunting for a button.
  const commit = async (categoryId: string) => {
    const raw = drafts[categoryId] ?? ''
    setErrors((e) => ({ ...e, [categoryId]: '' }))

    let cents = 0
    if (raw.trim() !== '') {
      try {
        cents = parseAmount(raw, settings.currency)
      } catch (err) {
        setErrors((e) => ({ ...e, [categoryId]: (err as Error).message }))
        return
      }
    }

    const existing = budgets?.find((b) => b.category_id === categoryId)
    const unchanged = (existing?.amount_cents ?? 0) === cents
    if (unchanged) return

    try {
      await setBudget.mutateAsync({ month, categoryId, amountCents: cents })
    } catch (err) {
      setErrors((e) => ({ ...e, [categoryId]: mapDbError(err) }))
    }
  }

  const onCopy = async () => {
    setNotice(null)
    const copied = await copyBudgets.mutateAsync({ from: previous, to: month })
    setNotice(copied === 0 ? `No budgets set in ${monthLabel(previous)}.` : `Copied ${copied} budgets.`)
  }

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Budgets"
        subtitle={
          <>
            Total budgeted{' '}
            <span data-testid="budget-total" className="font-medium text-ink">
              <Money
                cents={sumCents(visibleBudgets.map((b) => b.amount_cents))}
                currency={settings.currency}
                locale={settings.locale}
              />
            </span>
          </>
        }
        action={
          <Button variant="secondary" onClick={onCopy} disabled={copyBudgets.isPending}>
            Copy from {monthLabel(previous)}
          </Button>
        }
      />

      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}

      <Card variant="flush">
        <ul className="divide-y divide-slate-200">
          {budgetableCategories.map((category) => (
            <li key={category.id} className="flex items-center gap-3 px-4 py-3">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: category.color }}
                aria-hidden="true"
              />
              <label htmlFor={`budget-${category.id}`} className="flex-1 text-sm">
                {category.name}
              </label>
              <div className="flex flex-col items-end">
                <input
                  id={`budget-${category.id}`}
                  aria-label={`${category.name} budget`}
                  inputMode="decimal"
                  placeholder="—"
                  value={drafts[category.id] ?? ''}
                  onChange={(e) => setDrafts((d) => ({ ...d, [category.id]: e.target.value }))}
                  onBlur={() => commit(category.id)}
                  className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-right text-sm tabular-nums"
                />
                {errors[category.id] && (
                  <span role="alert" className="text-xs text-bad">{errors[category.id]}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-xs text-muted">Budgets are per month. Leave a category blank for no cap.</p>
    </section>
  )
}
```

- [ ] **Step 2: Add a fun category to the test fixture and a new assertion**

In `src/features/budgets/BudgetsPage.test.tsx`, change the `useCategories` mock:

```ts
vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [
      { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' },
      { id: 'cat-dining', name: 'Dining', color: '#d98b0b', is_fun: true },
    ],
    isLoading: false,
  }),
}))
```

Change the first test:

```tsx
  it('lists every live category, excluding fun-flagged ones', () => {
    renderPage()
    expect(screen.getByLabelText('Groceries budget')).toBeInTheDocument()
    expect(screen.getByLabelText('Rent budget')).toBeInTheDocument()
    expect(screen.queryByLabelText('Dining budget')).not.toBeInTheDocument()
  })
```

- [ ] **Step 3: Typecheck and test**

```bash
npx tsc -b
npm run test
```

- [ ] **Step 4: Commit**

```bash
git add src/features/budgets/BudgetsPage.tsx src/features/budgets/BudgetsPage.test.tsx
git commit -m "feat(budgets): exclude fun-flagged categories from the budget list"
```

---

### Task 5: Projection engine + Savings page projection card

**Files:**
- Create: `src/domain/projection.ts`
- Create: `src/domain/projection.test.ts`
- Create: `src/lib/chartTooltip.ts`
- Create: `src/components/MonthsSlider.tsx`
- Modify: `src/lib/types.ts`
- Modify: `src/features/dashboard/CategoryDonut.tsx`
- Modify: `src/features/savings/SavingsPage.tsx`

**Interfaces:**
- Produces: `projectSavings(startCents: number, monthlySaveCents: number, months: number): ProjectionPoint[]` where `ProjectionPoint = { month: number; balanceCents: number }`; `SavingsBalance.avg_monthly_save_cents: number`; `CHART_TOOLTIP_STYLE`, `CHART_TOOLTIP_ITEM_STYLE` (from `@/lib/chartTooltip`); `MonthsSlider({ id: string; months: number; onChange: (months: number) => void; max?: number })`.
- Consumes: Task 1's `savings_balance` RPC (`avg_monthly_save_cents`).

- [ ] **Step 1: Write `projectSavings`**

Create `src/domain/projection.ts`:

```ts
export type ProjectionPoint = { month: number; balanceCents: number }

/**
 * Linear projection: `months` points (month 1..months), each assuming a
 * constant monthlySaveCents added on top of startCents every month. Pure, no
 * I/O -- the one primitive behind the savings chart, the loan-impact
 * comparison, and the what-if sandbox, so "what will I have saved" is
 * answered the same way everywhere it's asked. A negative monthlySaveCents
 * projects a shrinking balance, which is the correct answer for an
 * overspending pace, not an error case.
 */
export function projectSavings(
  startCents: number,
  monthlySaveCents: number,
  months: number,
): ProjectionPoint[] {
  const points: ProjectionPoint[] = []
  for (let month = 1; month <= months; month++) {
    points.push({ month, balanceCents: startCents + monthlySaveCents * month })
  }
  return points
}
```

- [ ] **Step 2: Write the test**

Create `src/domain/projection.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { projectSavings } from './projection'

describe('projectSavings', () => {
  it('projects a linear balance forward month by month', () => {
    const points = projectSavings(100000, 50000, 3)
    expect(points).toEqual([
      { month: 1, balanceCents: 150000 },
      { month: 2, balanceCents: 200000 },
      { month: 3, balanceCents: 250000 },
    ])
  })

  it('returns exactly `months` points', () => {
    expect(projectSavings(0, 1000, 12)).toHaveLength(12)
  })

  it('handles a zero monthly rate as a flat line', () => {
    const points = projectSavings(50000, 0, 2)
    expect(points).toEqual([
      { month: 1, balanceCents: 50000 },
      { month: 2, balanceCents: 50000 },
    ])
  })

  it('handles a negative monthly rate as a shrinking balance', () => {
    const points = projectSavings(100000, -20000, 2)
    expect(points).toEqual([
      { month: 1, balanceCents: 80000 },
      { month: 2, balanceCents: 60000 },
    ])
  })

  it('returns an empty array for zero months', () => {
    expect(projectSavings(100000, 5000, 0)).toEqual([])
  })
})
```

- [ ] **Step 3: Run the new test**

```bash
npx vitest run src/domain/projection.test.ts
```

Expected: PASS (5 tests).

- [ ] **Step 4: Add `avg_monthly_save_cents` to `SavingsBalance`**

In `src/lib/types.ts`, change:

```ts
export type SavingsBalance = {
  month: string
  accrued_cents: number
  manual_cents: number
  total_cents: number
  current_month_cents: number
}
```

to:

```ts
export type SavingsBalance = {
  month: string
  accrued_cents: number
  manual_cents: number
  total_cents: number
  current_month_cents: number
  avg_monthly_save_cents: number
}
```

- [ ] **Step 5: Extract the shared chart tooltip style**

Create `src/lib/chartTooltip.ts`:

```ts
/**
 * Recharts' default tooltip is a white box with a grey border, which reads
 * as a browser artifact next to the app's own navy-and-white surfaces. Used
 * by every Recharts chart in the app (the category donut, and now the
 * savings/forecast line charts).
 */
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0d1b2e',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: '0.8125rem',
  boxShadow: '0 8px 24px -8px rgb(13 27 46 / 0.5)',
}

export const CHART_TOOLTIP_ITEM_STYLE = { color: '#ffffff' }
```

In `src/features/dashboard/CategoryDonut.tsx`, remove the local `TOOLTIP_STYLE` constant and its comment:

```tsx
/** Recharts' default tooltip is a white box with a grey border, which reads as
 *  a browser artifact next to the app's own surfaces. These pull it onto the
 *  navy chrome instead. */
const TOOLTIP_STYLE = {
  backgroundColor: '#0d1b2e',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: '0.8125rem',
  boxShadow: '0 8px 24px -8px rgb(13 27 46 / 0.5)',
}

```

and add the import instead:

```tsx
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
```

Change the `<Tooltip>` usage:

```tsx
            <Tooltip
              cursor={false}
              contentStyle={CHART_TOOLTIP_STYLE}
              itemStyle={CHART_TOOLTIP_ITEM_STYLE}
              formatter={(value, name) => [
                formatMoney(Number(value ?? 0), data.currency, data.locale),
                String(name ?? ''),
              ]}
            />
```

- [ ] **Step 6: Create the shared months slider**

Create `src/components/MonthsSlider.tsx`:

```tsx
type Props = {
  id: string
  months: number
  onChange: (months: number) => void
  max?: number
}

/**
 * The 1-60 month horizon control shared by the Savings page's projection
 * card and the Forecast what-if sandbox -- identical markup, so it lives
 * once rather than being retyped in both places.
 */
export function MonthsSlider({ id, months, onChange, max = 60 }: Props) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-medium">
          Months ahead
        </label>
        <span className="tabular-nums text-muted">{months}</span>
      </div>
      <input
        id={id}
        type="range"
        min={1}
        max={max}
        value={months}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-accent"
      />
    </div>
  )
}
```

- [ ] **Step 7: Add the Projection card to `SavingsPage.tsx`**

Replace the full file `src/features/savings/SavingsPage.tsx`:

```tsx
import { useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { formatMoney } from '@/lib/money'
import { todayISO, monthLabel } from '@/lib/dates'
import { projectSavings } from '@/domain/projection'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import type { SavingsEntry } from '@/lib/types'
import { useSavingsEntries, useDeleteSavingsEntry } from './useSavingsEntries'
import { useSavingsBalance } from './useSavingsBalance'
import { SavingsEntryForm } from './SavingsEntryForm'

export function SavingsPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: balance, isLoading: balanceLoading, error: balanceError } = useSavingsBalance(month)
  const { data: entries, isLoading: entriesLoading, error: entriesError } = useSavingsEntries()
  const remove = useDeleteSavingsEntry()

  const [editing, setEditing] = useState<SavingsEntry | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<SavingsEntry | null>(null)
  const [projectionMonths, setProjectionMonths] = useState(12)

  if (balanceLoading || entriesLoading || !settings || !balance) {
    return <PageSkeleton rows={2} />
  }
  if (balanceError || entriesError) {
    return <p role="alert" className="text-bad">Could not load your savings.</p>
  }

  const { currency, locale } = settings

  const projection = projectSavings(balance.total_cents, balance.avg_monthly_save_cents, projectionMonths)
  const projectedCents = projection[projection.length - 1].balanceCents
  const chartData = [{ month: 0, balanceCents: balance.total_cents }, ...projection]

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Savings"
        action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
      />

      <Card stagger={1}>
        <CardLabel>Balance as of {monthLabel(month, locale)}</CardLabel>
        <p data-testid="balance-total" className="text-4xl font-semibold tabular-nums">
          <Money cents={balance.total_cents} currency={currency} locale={locale} animate />
        </p>
        <div className="flex gap-6 border-t border-slate-100 pt-3 text-xs text-muted">
          <span>
            Accrued from monthly saving{' '}
            <span className="font-medium text-ink">
              <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
            </span>
          </span>
          <span>
            Added manually{' '}
            <span className="font-medium text-ink">
              <Money cents={balance.manual_cents} currency={currency} locale={locale} />
            </span>
          </span>
        </div>
        {balance.current_month_cents > 0 && (
          <p className="text-xs text-muted">
            Includes{' '}
            <Money
              cents={balance.current_month_cents}
              currency={currency}
              locale={locale}
              className="font-medium text-ink"
            />{' '}
            from {monthLabel(month, locale)}, which is still provisional and moves as you spend
            this month.
          </p>
        )}
      </Card>

      <Card stagger={2}>
        <CardTitle>Projection</CardTitle>
        <p className="text-sm text-muted">
          At your average pace of{' '}
          <Money
            cents={balance.avg_monthly_save_cents}
            currency={currency}
            locale={locale}
            className="font-medium text-ink"
          />{' '}
          a month.
        </p>

        <MonthsSlider id="projection-months" months={projectionMonths} onChange={setProjectionMonths} />

        <p data-testid="projection-headline" className="text-2xl font-semibold tabular-nums">
          In {projectionMonths} {projectionMonths === 1 ? 'month' : 'months'}:{' '}
          <Money cents={projectedCents} currency={currency} locale={locale} animate />
        </p>

        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis dataKey="month" hide />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => `Month ${label}`}
                formatter={(value) => [formatMoney(Number(value ?? 0), currency, locale), 'Balance']}
              />
              <Line type="monotone" dataKey="balanceCents" stroke="#1e3a5f" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <h2 className="text-base font-semibold tracking-tight">Manual entries</h2>

      {entries?.length === 0 ? (
        <EmptyState
          title="No manual entries"
          description="Record money saved from other sources — a bonus, a gift — or a withdrawal."
          action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-slate-200">
            {entries?.map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{entry.note ?? 'Manual entry'}</p>
                  <p className="text-xs text-muted">
                    {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
                      .format(new Date(`${entry.occurred_on}T00:00:00`))}
                  </p>
                </div>
                <Money
                  cents={entry.amount_cents}
                  currency={currency}
                  locale={locale}
                  className={`text-sm font-medium tabular-nums ${
                    entry.amount_cents < 0 ? 'text-bad' : 'text-good'
                  }`}
                />
                <RowAction
                  aria-label={`Edit ${entry.note ?? 'entry'}`}
                  onClick={() => setEditing(entry)}
                >
                  Edit
                </RowAction>
                <RowAction
                  tone="destructive"
                  aria-label={`Delete ${entry.note ?? 'entry'}`}
                  onClick={() => setPendingDelete(entry)}
                >
                  Delete
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New savings entry' : 'Edit savings entry'}
        onClose={() => setEditing(null)}
      >
        <SavingsEntryForm
          entry={editing && editing !== 'new' ? editing : undefined}
          defaultDate={todayISO()}
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this savings entry?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.note ?? 'Manual entry'} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={currency} locale={locale} />
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
```

- [ ] **Step 8: Typecheck and test**

```bash
npx tsc -b
npm run test
```

- [ ] **Step 9: Commit**

```bash
git add src/domain/projection.ts src/domain/projection.test.ts src/lib/chartTooltip.ts src/components/MonthsSlider.tsx src/lib/types.ts src/features/dashboard/CategoryDonut.tsx src/features/savings/SavingsPage.tsx
git commit -m "feat(savings): add the projection chart"
```

---

### Task 6: Loans

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/features/recurring/useRecurringRules.ts`
- Modify: `src/features/recurring/RecurringForm.tsx`
- Modify: `src/features/recurring/RecurringForm.test.tsx`
- Create: `src/features/loans/LoansPage.tsx`
- Modify: `src/components/AppShell.tsx`
- Modify: `src/components/AppShell.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `projectSavings` (Task 5), `useSavingsBalance` (existing), `useRecurringRules`/`useDeleteRule`/`RecurringForm` (existing, extended here).
- Produces: `RecurringRule.is_loan: boolean`; `RuleInput.is_loan: boolean`; `RecurringForm` gains an optional `defaultIsLoan?: boolean` prop; `LoansPage` component at `/loans`.

- [ ] **Step 1: Add `is_loan` to `RecurringRule` and `RuleInput`**

In `src/lib/types.ts`, change:

```ts
export type RecurringRule = {
  id: string
  household_id: string
  category_id: string
  label: string
  amount_cents: number
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
}
```

to:

```ts
export type RecurringRule = {
  id: string
  household_id: string
  category_id: string
  label: string
  amount_cents: number
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
  is_loan: boolean
}
```

In `src/features/recurring/useRecurringRules.ts`, change:

```ts
export type RuleInput = {
  category_id: string
  label: string
  amount_cents: number
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
}
```

to:

```ts
export type RuleInput = {
  category_id: string
  label: string
  amount_cents: number
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
  is_loan: boolean
}
```

(The mutation functions already spread `...input`, so no other change is needed in that file.)

- [ ] **Step 2: Add the loan checkbox to `RecurringForm`**

In `src/features/recurring/RecurringForm.tsx`, change the function signature:

```tsx
export function RecurringForm({
  rule,
  onDone,
  defaultIsLoan = false,
}: {
  rule?: RecurringRule
  onDone: () => void
  defaultIsLoan?: boolean
}) {
```

Add state next to the other `useState` calls:

```tsx
const [isLoan, setIsLoan] = useState(rule?.is_loan ?? defaultIsLoan)
```

Change the `payload` object built in `onSubmit`:

```tsx
    const payload = {
      label: label.trim(),
      amount_cents: cents,
      category_id: categoryId,
      day_of_month: dayNumber,
      // A new rule starts in the month you are viewing; editing never moves it.
      start_month: startMonth,
      end_month: endMonthValue,
      is_active: active,
      is_loan: isLoan,
    }
```

Add the checkbox in the JSX, immediately after the "Active" checkbox `<label>`:

```tsx
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Active
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isLoan} onChange={(e) => setIsLoan(e.target.checked)} />
        This is a loan or credit payment
      </label>
```

- [ ] **Step 3: Update `RecurringForm.test.tsx`**

Replace the full file:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { RecurringForm } from './RecurringForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useRecurringRules', () => ({
  useCreateRule: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateRule: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [{ id: 'cat-rent', name: 'Rent', color: '#3b6ef6' }],
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof RecurringForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/recurring?month=2026-07-01']}>
        <RecurringForm {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('RecurringForm', () => {
  it('creates a rule with cents and a day of month', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '5')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Rent',
      amount_cents: 80000,
      category_id: 'cat-rent',
      day_of_month: 5,
      start_month: '2026-07-01',
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('rejects a day above 28', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '31')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a day from 1 to 28')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a day below 1', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.clear(screen.getByLabelText('Day of month'))
    await user.type(screen.getByLabelText('Day of month'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a day from 1 to 28')).toBeInTheDocument()
  })

  it('requires a label', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a label')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('edits an existing rule and preserves its start month', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-01-01',
        end_month: null,
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '850')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 'rule-1',
      label: 'Rent',
      amount_cents: 85000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-01-01',
      end_month: null,
      is_active: true,
      is_loan: false,
    })
  })

  it('creates a rule with an end month', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Label'), 'Rent')
    await user.type(screen.getByLabelText('Amount'), '800')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.type(screen.getByLabelText('End month (optional)'), '2026-12')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Rent',
      amount_cents: 80000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-07-01',
      end_month: '2026-12-01',
      is_active: true,
      is_loan: false,
    })
  })

  it('prefills an existing end month for editing', () => {
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-01-01',
        end_month: '2026-12-01',
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('End month (optional)')).toHaveValue('2026-12')
  })

  it('rejects an end month before the start month', async () => {
    const user = userEvent.setup()
    renderForm({
      rule: {
        id: 'rule-1',
        household_id: 'h-1',
        category_id: 'cat-rent',
        label: 'Rent',
        amount_cents: 80000,
        day_of_month: 1,
        start_month: '2026-06-01',
        end_month: null,
        is_active: true,
        is_loan: false,
      },
      onDone: vi.fn(),
    })

    await user.type(screen.getByLabelText('End month (optional)'), '2026-01')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('End month must be on or after the start month')).toBeInTheDocument()
    expect(updateMutate).not.toHaveBeenCalled()
  })

  it('defaults the loan flag to true when the caller sets defaultIsLoan', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn(), defaultIsLoan: true })

    await user.type(screen.getByLabelText('Label'), 'Car loan')
    await user.type(screen.getByLabelText('Amount'), '350')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      label: 'Car loan',
      amount_cents: 35000,
      category_id: 'cat-rent',
      day_of_month: 1,
      start_month: '2026-07-01',
      end_month: null,
      is_active: true,
      is_loan: true,
    })
  })
})
```

- [ ] **Step 4: Create `LoansPage.tsx`**

Create `src/features/loans/LoansPage.tsx`:

```tsx
import { useState } from 'react'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card, CardLabel } from '@/components/Card'
import { Money } from '@/components/Money'
import { projectSavings } from '@/domain/projection'
import { sumCents } from '@/lib/money'
import { currentMonthKey } from '@/lib/dates'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'
import { useRecurringRules, useDeleteRule } from '@/features/recurring/useRecurringRules'
import { RecurringForm } from '@/features/recurring/RecurringForm'
import type { RecurringRule } from '@/lib/types'

const IMPACT_MONTHS = 12

export function LoansPage() {
  const month = currentMonthKey()
  const { data: rules, isLoading, error } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: balance, isLoading: balanceLoading } = useSavingsBalance(month)
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)
  const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)

  if (isLoading || balanceLoading || !settings) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load loans.</p>

  const loans = (rules ?? []).filter((r) => r.is_loan)
  // Mirrors ensure_recurring_materialized's own eligibility check: active,
  // and this month falls within [start_month, end_month or unbounded].
  const activeLoans = loans.filter(
    (r) => r.is_active && r.start_month <= month && (!r.end_month || r.end_month >= month),
  )
  const totalMonthlyLoanCents = sumCents(activeLoans.map((r) => r.amount_cents))

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? 'Unknown'

  // "Without these loans" runs the same average pace with the loan payments
  // added back in, and diffs it against the real pace (which already
  // reflects them, since a materialized loan expense reduces spent_cents
  // like any other expense) at a fixed 12-month horizon.
  const withLoans = balance
    ? projectSavings(balance.total_cents, balance.avg_monthly_save_cents, IMPACT_MONTHS)
    : []
  const withoutLoans = balance
    ? projectSavings(
        balance.total_cents,
        balance.avg_monthly_save_cents + totalMonthlyLoanCents,
        IMPACT_MONTHS,
      )
    : []
  const impactCents =
    withoutLoans.length > 0 && withLoans.length > 0
      ? withoutLoans[withoutLoans.length - 1].balanceCents - withLoans[withLoans.length - 1].balanceCents
      : 0

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Loans"
        subtitle={
          totalMonthlyLoanCents > 0 ? (
            <>
              Total monthly payment{' '}
              <span className="font-medium text-ink">
                <Money cents={totalMonthlyLoanCents} currency={settings.currency} locale={settings.locale} />
              </span>
            </>
          ) : undefined
        }
        action={<Button onClick={() => setEditing('new')}>Add loan</Button>}
      />

      {loans.length === 0 ? (
        <EmptyState
          title="No loans yet"
          description="Add a car loan, a personal loan, or any other credit payment to see how it affects your monthly expenses and savings."
          action={<Button onClick={() => setEditing('new')}>Add loan</Button>}
        />
      ) : (
        <>
          {totalMonthlyLoanCents > 0 && (
            <Card stagger={1}>
              <CardLabel>Without these loans, in {IMPACT_MONTHS} months</CardLabel>
              <p className="text-2xl font-semibold tabular-nums text-good">
                +<Money cents={impactCents} currency={settings.currency} locale={settings.locale} />
              </p>
              <p className="text-xs text-muted">
                Based on your average savings pace of{' '}
                <Money
                  cents={balance?.avg_monthly_save_cents ?? 0}
                  currency={settings.currency}
                  locale={settings.locale}
                />{' '}
                a month, which already reflects these payments.
              </p>
            </Card>
          )}

          <Card variant="flush">
            <ul className="divide-y divide-slate-200">
              {loans.map((rule) => (
                <li key={rule.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {rule.label}
                      {!rule.is_active && <span className="ml-2 text-xs text-muted">(paused)</span>}
                    </p>
                    <p className="text-xs text-muted">
                      {nameOf(rule.category_id)} · day {rule.day_of_month}
                    </p>
                  </div>
                  <Money
                    cents={rule.amount_cents}
                    currency={settings.currency}
                    locale={settings.locale}
                    className="text-sm font-medium tabular-nums"
                  />
                  <RowAction onClick={() => setEditing(rule)}>Edit</RowAction>
                  <RowAction tone="destructive" onClick={() => setPendingDelete(rule)}>
                    Delete
                  </RowAction>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New loan' : 'Edit loan'}
        onClose={() => setEditing(null)}
      >
        <RecurringForm
          rule={editing && editing !== 'new' ? editing : undefined}
          defaultIsLoan
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this loan?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.label} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={settings.currency} locale={settings.locale} />.
              Expenses it already generated are not affected.
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) remove.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </section>
  )
}
```

- [ ] **Step 5: Add the Loans nav entry and route**

In `src/components/AppShell.tsx`, change the `NAV` array:

```ts
const NAV = [
  { to: '/', label: 'Dashboard' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/savings', label: 'Savings' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/loans', label: 'Loans' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]
```

In `src/App.tsx`, add the import:

```tsx
import { LoansPage } from '@/features/loans/LoansPage'
```

and add the route, after `/recurring`:

```tsx
        <Route path="/recurring" element={<RecurringPage />} />
        <Route path="/loans" element={<LoansPage />} />
```

- [ ] **Step 6: Update `AppShell.test.tsx`**

Change the test:

```tsx
  it('opens to show all eight sections', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))

    const menu = screen.getByRole('navigation', { name: 'Sections' })
    for (const label of ['Dashboard', 'Expenses', 'Budgets', 'Savings', 'Recurring', 'Loans', 'Categories', 'Settings']) {
      expect(within(menu).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })
```

- [ ] **Step 7: Typecheck and test**

```bash
npx tsc -b
npm run test
```

- [ ] **Step 8: Commit**

```bash
git add src/lib/types.ts src/features/recurring/useRecurringRules.ts src/features/recurring/RecurringForm.tsx src/features/recurring/RecurringForm.test.tsx src/features/loans/LoansPage.tsx src/components/AppShell.tsx src/components/AppShell.test.tsx src/App.tsx
git commit -m "feat(loans): add the Loans page and its savings impact"
```

---

### Task 7: Forecast (what-if sandbox)

**Files:**
- Create: `src/features/forecast/ForecastPage.tsx`
- Modify: `src/components/AppShell.tsx`
- Modify: `src/components/AppShell.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `projectSavings`, `MonthsSlider`, `CHART_TOOLTIP_STYLE`/`CHART_TOOLTIP_ITEM_STYLE` (Task 5); `splitRemaining` (existing, `@/domain/savings`); `useSalary` (existing, `@/features/settings/useSalary`); `useMonthDashboard` (existing).

- [ ] **Step 1: Create `ForecastPage.tsx`**

Create `src/features/forecast/ForecastPage.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Card, CardTitle, CardLabel } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { Input } from '@/components/Input'
import { Money } from '@/components/Money'
import { MonthsSlider } from '@/components/MonthsSlider'
import { CHART_TOOLTIP_STYLE, CHART_TOOLTIP_ITEM_STYLE } from '@/lib/chartTooltip'
import { formatMoney } from '@/lib/money'
import { currentMonthKey } from '@/lib/dates'
import { splitRemaining } from '@/domain/savings'
import { projectSavings } from '@/domain/projection'
import { useSettings } from '@/features/settings/useSettings'
import { useSalary } from '@/features/settings/useSalary'
import { useMonthDashboard } from '@/features/dashboard/useMonthDashboard'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'

const toMajorUnits = (cents: number) => (cents / 100).toFixed(2)

// Loose on purpose: this is a live what-if preview, not a form that submits
// -- an invalid or partial keystroke just holds the projection at zero
// rather than blocking input with an error the user has to clear.
const toCents = (input: string) => {
  const value = Number(input)
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : 0
}

export function ForecastPage() {
  const month = currentMonthKey()
  const { data: settings, isLoading: settingsLoading } = useSettings()
  const { data: salary, isLoading: salaryLoading } = useSalary(month)
  const { data: dashboard, isLoading: dashboardLoading } = useMonthDashboard(month)
  const { data: balance, isLoading: balanceLoading, error } = useSavingsBalance(month)

  const [salaryInput, setSalaryInput] = useState('')
  const [expensesInput, setExpensesInput] = useState('')
  const [savePercentInput, setSavePercentInput] = useState('')
  const [months, setMonths] = useState(12)

  // Each field seeds itself once from the household's real numbers as they
  // arrive, then the user is free to type over it -- mirrors the pattern
  // SettingsPage uses for its own salary field.
  useEffect(() => {
    if (salary) setSalaryInput(toMajorUnits(salary.amountCents))
  }, [salary?.amountCents])

  useEffect(() => {
    if (dashboard) setExpensesInput(toMajorUnits(dashboard.spent_cents))
  }, [dashboard?.spent_cents])

  useEffect(() => {
    if (settings) setSavePercentInput(String(settings.save_percent))
  }, [settings?.save_percent])

  const loading =
    settingsLoading || salaryLoading || dashboardLoading || balanceLoading || !settings || !balance
  if (loading) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load your forecast.</p>

  const { currency, locale } = settings
  const savePercent = Math.min(100, Math.max(0, Number(savePercentInput) || 0))
  const hypothetical = splitRemaining(toCents(salaryInput), toCents(expensesInput), savePercent)

  const realLine = projectSavings(balance.total_cents, balance.avg_monthly_save_cents, months)
  const whatIfLine = projectSavings(balance.total_cents, hypothetical.saveCents, months)
  const chartData = [
    { month: 0, real: balance.total_cents, whatIf: balance.total_cents },
    ...realLine.map((point, i) => ({
      month: point.month,
      real: point.balanceCents,
      whatIf: whatIfLine[i].balanceCents,
    })),
  ]

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Forecast"
        subtitle="Try different numbers and see how they'd change your savings. Nothing here is saved."
      />

      <Card stagger={1}>
        <CardTitle>Your numbers</CardTitle>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Input
            label="Monthly salary"
            inputMode="decimal"
            value={salaryInput}
            onChange={(e) => setSalaryInput(e.target.value)}
          />
          <Input
            label="Monthly expenses"
            inputMode="decimal"
            value={expensesInput}
            onChange={(e) => setExpensesInput(e.target.value)}
          />
          <Input
            label="Save %"
            type="number"
            min={0}
            max={100}
            value={savePercentInput}
            onChange={(e) => setSavePercentInput(e.target.value)}
          />
        </div>
      </Card>

      <Card stagger={2}>
        <CardTitle>Projection</CardTitle>

        <MonthsSlider id="forecast-months" months={months} onChange={setMonths} />

        <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-3">
          <div>
            <CardLabel>At your real pace</CardLabel>
            <p className="text-lg font-semibold tabular-nums">
              <Money cents={realLine[realLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
          <div>
            <CardLabel>With these numbers</CardLabel>
            <p data-testid="forecast-whatif" className="text-lg font-semibold tabular-nums text-accent">
              <Money cents={whatIfLine[whatIfLine.length - 1].balanceCents} currency={currency} locale={locale} />
            </p>
          </div>
        </div>

        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis dataKey="month" hide />
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => `Month ${label}`}
                formatter={(value, name) => [
                  formatMoney(Number(value ?? 0), currency, locale),
                  name === 'real' ? 'Real pace' : 'What-if',
                ]}
              />
              <Line type="monotone" dataKey="real" stroke="#1e3a5f" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="whatIf" stroke="#d8b878" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </section>
  )
}
```

- [ ] **Step 2: Add the Forecast nav entry and route**

In `src/components/AppShell.tsx`, change the `NAV` array:

```ts
const NAV = [
  { to: '/', label: 'Dashboard' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/savings', label: 'Savings' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/loans', label: 'Loans' },
  { to: '/forecast', label: 'Forecast' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]
```

In `src/App.tsx`, add the import:

```tsx
import { ForecastPage } from '@/features/forecast/ForecastPage'
```

and add the route, after `/loans`:

```tsx
        <Route path="/loans" element={<LoansPage />} />
        <Route path="/forecast" element={<ForecastPage />} />
```

- [ ] **Step 3: Update `AppShell.test.tsx`**

Change the test:

```tsx
  it('opens to show all nine sections', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')

    await user.click(screen.getByRole('button', { name: 'Open sections menu' }))

    const menu = screen.getByRole('navigation', { name: 'Sections' })
    for (const label of [
      'Dashboard',
      'Expenses',
      'Budgets',
      'Savings',
      'Recurring',
      'Loans',
      'Forecast',
      'Categories',
      'Settings',
    ]) {
      expect(within(menu).getByRole('link', { name: label })).toBeInTheDocument()
    }
  })
```

- [ ] **Step 4: Typecheck and test**

```bash
npx tsc -b
npm run test
```

- [ ] **Step 5: Commit**

```bash
git add src/features/forecast/ForecastPage.tsx src/components/AppShell.tsx src/components/AppShell.test.tsx src/App.tsx
git commit -m "feat(forecast): add the what-if sandbox"
```

---

### Task 8: Final verification

**Files:** none (verification only).

- [ ] **Step 1: Full typecheck, lint, and test**

```bash
npx tsc -b
npm run lint
npm run test
```

Expected: clean typecheck, only the pre-existing `AuthProvider.tsx` fast-refresh lint warning, all tests passing.

- [ ] **Step 2: Production build**

```bash
npm run build
```

Expected: succeeds; note the new bundle size (Recharts' `LineChart` is already pulled in via `PieChart`, so this should not add a new heavy dependency).

- [ ] **Step 3: Browser walkthrough**

Start the dev server (or ask the human to, per this project's established practice) and manually verify:
- Flag a category as fun spending in Categories; add an expense to it; confirm the dashboard's Spent/Remaining/burn rate/category donut/budgets are unaffected and the new Fun Spending card shows it.
- Confirm that category no longer appears in the Budgets list.
- Savings page: the Projection card's slider updates the chart and headline live.
- Add a loan in the new Loans page; confirm the impact figure appears and the loan shows up on the Recurring page too (shared form).
- Forecast page: edit the salary/expenses/save % fields and confirm the what-if line moves independently of the real-pace line, and that navigating away and back resets it (nothing persisted).

This step has no automated verification — report what you observed.
