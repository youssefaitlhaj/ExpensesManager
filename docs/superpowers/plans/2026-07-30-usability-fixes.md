# Usability Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship five independent usability fixes to the already-built ExpensesManager app: styled delete confirmations, month persistence across navigation, a category color picker, a salary carry-forward toggle, and JSON import/export.

**Architecture:** Each fix touches only the feature(s) it concerns — no shared infrastructure changes except one new `ConfirmDialog` component (styled like the existing `Sheet`) and two small SQL migrations (a `salary_recurring` column plus a fallback-resolving function, and an all-or-nothing `import_household_data` function). Nothing here changes the shape of anything an existing page already renders unless that page is the one being fixed.

**Tech Stack:** React 19, TanStack Query 5, react-hook-form + zod, Supabase Postgres/PostgREST/RPC — all already in place, no new dependencies.

**Spec:** `docs/superpowers/specs/2026-07-30-usability-fixes-design.md`

## Global Constraints

- **No new automated tests.** The spec explicitly defers verification to manual testing by the
  person using the app. Every task ends with a `npx tsc -b` check (the project's real type-check —
  never bare `tsc --noEmit`, which type-checks nothing against this project's root
  `tsconfig.json`) and a plain-English description of what to click through manually. The existing
  Vitest (214+ tests) and pgTAP (70 tests) suites must still pass unchanged after every task — run
  both at the end of each task as a regression check, not as new test-writing. **"Unchanged" means
  the same tests keep passing, not that no test file is ever touched.** Task 6 intentionally
  changes `useSalary`'s return shape, and `SettingsPage.test.tsx` already mocks that hook with the
  old shape — its fixtures/mocks and the `updateSettings.toHaveBeenCalledWith(...)` assertions
  (which will need `salary_recurring` added) must be updated to match, or those 15 existing tests
  will fail. This is required maintenance of an existing test file to track an intentional
  interface change, not new test-writing — do not skip it and do not add any test case that wasn't
  already there.
- Money is integer cents everywhere; go through `parseAmount`/`formatMoney` from `@/lib/money` at
  every boundary. Never floats.
- Months are always `YYYY-MM-01` strings (`MonthKey` from `@/lib/dates`).
- Shared helpers are mandatory where relevant: `getHouseholdId(queryClient)` from
  `@/lib/useHouseholdId` (never an inline `household_members` query), `mapDbError(err, overrides?)`
  from `@/lib/dbError` (never hand-rolled error-code mapping). Never send `created_by`/`created_at`
  in an insert or update — a database trigger force-sets both.
- Local Supabase runs via `npx supabase ...` (the CLI is not installed globally in this project).
  `npm run test:db` runs pgTAP; `npm run test` runs Vitest.
- Any mutation invalidating `['dashboard']` must also invalidate `['savings-balance']`, and vice
  versa for anything that changes accrual.

---

## File Structure

```
src/
  components/
    ConfirmDialog.tsx          new — shared styled confirm dialog
  features/
    expenses/ExpenseList.tsx           modify — delete confirmation
    recurring/RecurringPage.tsx        modify — delete confirmation
    savings/SavingsPage.tsx            modify — delete confirmation
    categories/CategoryForm.tsx        modify — native color picker alongside presets
    settings/
      useSalary.ts                     modify — resolves the effective (carried-forward) salary
      useSettings.ts                   modify — salary_recurring in the update payload
      useHouseholdExport.ts            new — client-side JSON export
      useHouseholdImport.ts            new — import mutation hook
      ImportExportCard.tsx             new — Settings page UI for both
      SettingsPage.tsx                 modify — carry-forward checkbox + renders ImportExportCard
  components/AppShell.tsx              modify — nav links carry the current month forward
  lib/types.ts                         modify — salary_recurring on HouseholdSettings
supabase/migrations/
  0007_salary_recurring.sql    new — column + effective_salary_for_month() + month_dashboard update
  0008_import_export.sql       new — import_household_data()
```

---

## Task 1: Shared confirm dialog

**Files:**
- Create: `src/components/ConfirmDialog.tsx`

**Interfaces:**
- Consumes: `Button` from `@/components/Button`
- Produces: `<ConfirmDialog open title description confirmLabel? onConfirm onCancel />` — used by
  Tasks 2, 5 (settings), and nothing else in this plan, but written as a general-purpose component
  any future delete/destructive action can reuse.

- [ ] **Step 1: Implement the component**

`src/components/ConfirmDialog.tsx`:

```tsx
import { useEffect, type ReactNode } from 'react'
import { Button } from './Button'

type Props = {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Styled like Sheet (same overlay/card treatment) rather than the browser's
 * native confirm(), so a destructive action asks in the app's own voice.
 * role="alertdialog" (not Sheet's "dialog") is the correct ARIA role for a
 * dialog whose purpose is a yes/no interruption rather than general content.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40" onClick={onCancel} aria-hidden="true" />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-sm rounded-t-2xl bg-white p-5 sm:rounded-2xl"
      >
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-muted">{description}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="danger" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Verify**

Run: `npx tsc -b`
Expected: clean, no errors. (Nothing renders this component yet — Task 2 wires it in.)

- [ ] **Step 3: Commit**

```bash
git add src/components/ConfirmDialog.tsx
git commit -m "feat: add shared styled confirm dialog"
```

---

## Task 2: Wire delete confirmations into Expenses, Recurring, Savings

**Files:**
- Modify: `src/features/expenses/ExpenseList.tsx`
- Modify: `src/features/expenses/ExpenseList.test.tsx` (existing test updated — see Step 4)
- Modify: `src/features/recurring/RecurringPage.tsx`
- Modify: `src/features/savings/SavingsPage.tsx`

**Interfaces:**
- Consumes: `ConfirmDialog` from `@/components/ConfirmDialog` (Task 1)
- Produces: nothing new for later tasks — this is a leaf UI change

`RecurringPage` and `SavingsPage` have no existing test files (confirmed — only `ExpenseList` does),
so only `ExpenseList.test.tsx` needs updating alongside the behavior change.

- [ ] **Step 1: ExpenseList — add pending-delete state and the dialog**

`src/features/expenses/ExpenseList.tsx` — add `useState` to the React import, add `ConfirmDialog`
and `Money` (already imported) usage, hold the pending expense (not just its id) so the dialog can
show its category and amount:

```tsx
import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money } from '@/components/Money'
import { sumCents } from '@/lib/money'
import type { ExpenseWithCategory } from '@/lib/types'
```

Inside `ExpenseList`, before the `return`:

```tsx
const [pendingDelete, setPendingDelete] = useState<ExpenseWithCategory | null>(null)
```

Change the existing delete button's `onClick` from `() => onDelete(expense.id)` to:

```tsx
onClick={() => setPendingDelete(expense)}
```

After the closing `</div>` of the component's outer `<div className="flex flex-col gap-4">`, but
still inside the component, add the dialog (it renders once, outside the per-day `.map`):

```tsx
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this expense?"
        description={
          pendingDelete && (
            <>
              {pendingDelete.category?.name ?? 'Uncategorized'} —{' '}
              <Money cents={pendingDelete.amount_cents} currency={currency} locale={locale} />
            </>
          )
        }
        onConfirm={() => {
          if (pendingDelete) onDelete(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />
```

The component's return needs an outer fragment or wrapping element if it doesn't already have one
at the top level containing both the day-groups `<div>` and this dialog — wrap the existing
`<div className="flex flex-col gap-4">...</div>` and the new `<ConfirmDialog />` in a
`<><div>...</div><ConfirmDialog .../></>` fragment.

- [ ] **Step 2: RecurringPage — same pattern**

`src/features/recurring/RecurringPage.tsx` — add the import and state (this file already imports
`useState` and `Money`):

```tsx
import { ConfirmDialog } from '@/components/ConfirmDialog'
```

```tsx
const [pendingDelete, setPendingDelete] = useState<RecurringRule | null>(null)
```

Change the rule row's delete button `onClick` from `() => remove.mutate(rule.id)` to:

```tsx
onClick={() => setPendingDelete(rule)}
```

Add before the closing `</section>`:

```tsx
      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete this recurring rule?"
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
```

- [ ] **Step 3: SavingsPage — same pattern**

`src/features/savings/SavingsPage.tsx` — add the import (this file already imports `useState` and
`Money`):

```tsx
import { ConfirmDialog } from '@/components/ConfirmDialog'
```

```tsx
const [pendingDelete, setPendingDelete] = useState<SavingsEntry | null>(null)
```

Change the entry row's delete button `onClick` from `() => remove.mutate(entry.id)` to:

```tsx
onClick={() => setPendingDelete(entry)}
```

Add before the closing `</section>`:

```tsx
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
```

- [ ] **Step 4: Update the one existing test this behavior change breaks**

`src/features/expenses/ExpenseList.test.tsx` has an existing test, "calls onDelete with the
expense id" (around line 61), that clicks "Delete" and asserts `onDelete` fires immediately — that
assertion is now wrong, since clicking "Delete" opens the confirmation dialog instead. Update it to
click through the dialog before asserting, without adding or removing any other test:

```ts
it('calls onDelete with the expense id after confirming', async () => {
  const onDelete = vi.fn()
  const user = userEvent.setup()
  render(<ExpenseList expenses={expenses} {...props} onDelete={onDelete} />)

  await user.click(screen.getAllByRole('button', { name: /Delete/ })[0])
  await user.click(screen.getByRole('button', { name: 'Delete' }))
  expect(onDelete).toHaveBeenCalledWith('e1')
})
```

(Renamed to describe what it now tests — the assertion itself is unchanged, only the extra click
needed to confirm.) The row's own delete button and the dialog's confirm button are both named
"Delete", which is why the first click uses the `/Delete/` pattern matching the row (there are
multiple such buttons, `getAllByRole` picks the first) and the second uses the exact string
`'Delete'` matching only the dialog's single confirm button, which is the only one on screen once
the dialog is open.

- [ ] **Step 5: Verify**

Run: `npx tsc -b` — expected clean.
Run: `npm run test` — expected the same total count as before this task (one test renamed, none
added or removed), all passing.

Manual check: `npm run dev`, open Expenses, click a row's "Delete" — a card should appear naming
the category and amount with Cancel/Delete buttons, not a browser popup. Cancel must leave the row
in place; Delete must remove it. Repeat for a Recurring rule and a Savings entry (neither has an
existing test file, so nothing else to update there).

- [ ] **Step 6: Commit**

```bash
git add src/features/expenses/ExpenseList.tsx src/features/expenses/ExpenseList.test.tsx src/features/recurring/RecurringPage.tsx src/features/savings/SavingsPage.tsx
git commit -m "feat: confirm before deleting expenses, recurring rules, and savings entries"
```

---

## Task 3: Month persists across navigation

**Files:**
- Modify: `src/components/AppShell.tsx`

**Interfaces:**
- Consumes: `useMonthParam` from `@/hooks/useMonthParam`
- Produces: nothing new for later tasks

- [ ] **Step 1: Carry the current month into every month-scoped nav link**

`src/components/AppShell.tsx` — add the import and read the current month:

```tsx
import { useMonthParam } from '@/hooks/useMonthParam'
```

Inside `AppShell`, alongside the existing `useOnlineStatus()`/`useLocation()` calls:

```tsx
const { month } = useMonthParam()
```

Add a helper just above the `return`, reusing the existing `MONTH_SCOPED` array:

```tsx
const hrefFor = (path: string) => (MONTH_SCOPED.includes(path) ? `${path}?month=${month}` : path)
```

In both `NAV.map(...)` blocks (the desktop sidebar `<ul>` and the mobile `<nav>` at the bottom),
change `to={item.to}` to `to={hrefFor(item.to)}`. The `end={item.to === '/'}` prop stays keyed off
`item.to` (the bare path), not the href — that comparison is unrelated to the query string.

- [ ] **Step 2: Verify**

Run: `npx tsc -b` — expected clean.
Run: `npm run test` — expected unchanged pass count (no existing test pins the old bare-path
`to` values in a way this would break; `AppShell` tests, if any, assert on rendered text/active
state, not exact href strings — confirm by reading the file if it exists before assuming).

Manual check: `npm run dev`, on the Dashboard switch to a past or future month, then click
Expenses in the sidebar — the same month should stay selected, not reset to the current month.
Repeat clicking through Budgets, Savings, and Settings. Clicking Categories (never month-scoped)
should carry no `?month=` and that's correct — it was never part of `MONTH_SCOPED`.

- [ ] **Step 3: Commit**

```bash
git add src/components/AppShell.tsx
git commit -m "fix: keep the selected month when navigating between sections"
```

---

## Task 4: Category color — presets plus a custom picker

**Files:**
- Modify: `src/features/categories/CategoryForm.tsx`

**Interfaces:**
- Consumes: nothing new
- Produces: nothing new for later tasks

- [ ] **Step 1: Add the native color picker beside the existing swatches**

`src/features/categories/CategoryForm.tsx` — inside the existing `<fieldset>`, after the swatch
`<div className="flex flex-wrap gap-2">...</div>`, add:

```tsx
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label="Custom color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-8 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
          />
          <span className="text-xs text-muted">Or pick any custom color</span>
        </div>
```

No other change — both the swatch buttons and the new input already set the same `color` state
declared at the top of the component, so whichever is touched last is what gets saved.

- [ ] **Step 2: Verify**

Run: `npx tsc -b` — expected clean.
Run: `npm run test` — expected unchanged pass count.

Manual check: `npm run dev`, open Categories, add or edit a category. Clicking a preset swatch
should still ring-highlight it and set that color. Using the new color input to pick a custom
color should update the preview/selection away from any swatch; saving should persist whichever
was chosen last.

- [ ] **Step 3: Commit**

```bash
git add src/features/categories/CategoryForm.tsx
git commit -m "feat: add a custom color picker alongside category color presets"
```

---

## Task 5: Salary carry-forward — schema and SQL

**Files:**
- Create: `supabase/migrations/0007_salary_recurring.sql`

**Interfaces:**
- Consumes: existing `household_settings`, `monthly_salaries` tables
- Produces:
  - `household_settings.salary_recurring boolean not null default false`
  - `effective_salary_for_month(p_month date) returns jsonb` with keys `amount_cents`,
    `is_inherited`, `source_month`
  - `month_dashboard`'s `salary_cents` now resolves through the same fallback rule

- [ ] **Step 1: Write the migration**

`supabase/migrations/0007_salary_recurring.sql`:

```sql
-- When on, a month with no explicit salary entry inherits the most recent
-- earlier month's amount instead of reporting zero.
alter table household_settings
  add column salary_recurring boolean not null default false;

-- Resolves the effective salary for a month: that month's own explicit entry
-- if one exists; otherwise, when salary_recurring is on, the most recent
-- earlier month's entry; otherwise zero. Editing a specific month's salary
-- (the existing upsert in useSetSalary) always writes that month's own row,
-- so a raise entered for a future month becomes the new baseline every month
-- after it inherits from, while every already-recorded month keeps exactly
-- what was recorded — nothing here ever rewrites monthly_salaries itself.
create or replace function public.effective_salary_for_month(p_month date)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  hid uuid;
  recurring boolean;
  explicit_cents bigint;
  fallback_cents bigint;
  fallback_month date;
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then
    return jsonb_build_object('amount_cents', 0, 'is_inherited', false, 'source_month', null);
  end if;

  select salary_recurring into recurring
  from household_settings where household_id = hid;

  select amount_cents into explicit_cents
  from monthly_salaries
  where household_id = hid and month = month_start;

  if explicit_cents is not null then
    return jsonb_build_object('amount_cents', explicit_cents, 'is_inherited', false, 'source_month', null);
  end if;

  if recurring then
    select amount_cents, month into fallback_cents, fallback_month
    from monthly_salaries
    where household_id = hid and month < month_start
    order by month desc
    limit 1;

    if fallback_cents is not null then
      return jsonb_build_object('amount_cents', fallback_cents, 'is_inherited', true, 'source_month', fallback_month);
    end if;
  end if;

  return jsonb_build_object('amount_cents', 0, 'is_inherited', false, 'source_month', null);
end;
$$;

-- month_dashboard now resolves salary through the same fallback rule, so a
-- carried-forward salary is already reflected the first time a new month's
-- dashboard is opened, with no action needed on that month specifically.
-- (This re-derives `hid` a second time via effective_salary_for_month, the
-- same small duplication month_dashboard and savings_balance already each
-- accept for their own household lookups — not worth optimizing away at
-- this data scale.)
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
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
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
    select category_id, amount_cents, recurring_rule_id
    from expenses
    where household_id = hid
      and occurred_on >= month_start
      and occurred_on < month_end
  ),
  totals as (
    select
      coalesce(sum(amount_cents), 0) as spent_cents,
      coalesce(sum(amount_cents) filter (where recurring_rule_id is not null), 0) as fixed_cents,
      coalesce(sum(amount_cents) filter (where recurring_rule_id is null), 0) as variable_cents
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
    group by c.id, c.name, c.color
    having coalesce(sum(e.amount_cents), 0) > 0
        or exists (select 1 from budgets b
                   where b.household_id = hid and b.category_id = c.id and b.month = month_start)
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
    'save_percent', s.save_percent,
    'remaining_cents', sal.amount_cents - t.spent_cents,
    'save_cents', case
      when sal.amount_cents - t.spent_cents <= 0 then 0
      else round((sal.amount_cents - t.spent_cents) * s.save_percent / 100.0)
    end,
    'fun_cents', case
      when sal.amount_cents - t.spent_cents <= 0 then 0
      else (sal.amount_cents - t.spent_cents)
           - round((sal.amount_cents - t.spent_cents) * s.save_percent / 100.0)
    end,
    'categories', coalesce(
      (select jsonb_agg(jsonb_build_object(
        'category_id', pc.id,
        'name', pc.name,
        'color', pc.color,
        'spent_cents', pc.spent_cents,
        'budget_cents', pc.budget_cents
      )) from per_category pc),
      '[]'::jsonb
    )
  )
  into result
  from settings s, salary sal, totals t;

  return result;
end;
$$;
```

- [ ] **Step 2: Apply and verify against the existing suite**

```bash
npx supabase db reset
npm run test:db
```

Expected: all four migrations apply, and the existing 70 pgTAP assertions still pass unchanged —
`salary_recurring` defaults to `false`, so every existing test's behavior (which never sets this
flag) is untouched.

- [ ] **Step 3: Manual verification of the new function**

With the local instance running, as a signed-in user (via the app or a PostgREST call with a real
JWT):

```sql
select public.effective_salary_for_month('2026-08-01');
```

For a household with no `monthly_salaries` row for August and `salary_recurring = false`, expect
`{"amount_cents": 0, "is_inherited": false, "source_month": null}`. Set
`salary_recurring = true` on that household's settings, insert a July salary row, and re-run for
August — expect `is_inherited: true` and `source_month: "2026-07-01"`. Insert an explicit August
row and re-run — expect that August row's own amount with `is_inherited: false`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0007_salary_recurring.sql
git commit -m "feat: add salary carry-forward column and effective-salary resolution"
```

---

## Task 6: Salary carry-forward — client and Settings UI

**Files:**
- Modify: `src/lib/types.ts`
- Modify: `src/features/settings/useSettings.ts`
- Modify: `src/features/settings/useSalary.ts`
- Modify: `src/features/settings/SettingsPage.tsx`
- Modify: `src/features/settings/SettingsPage.test.tsx` (existing mocks/assertions updated to
  match the interface change below — see Step 5)

**Interfaces:**
- Consumes: `effective_salary_for_month` RPC (Task 5)
- Produces: `useSalary(month)` now resolves to `{ amountCents, isInherited, sourceMonth }` instead
  of a bare `number` — this is a breaking change to that hook's return shape, contained entirely
  within this task since `SettingsPage.tsx` is its only caller

- [ ] **Step 1: Add `salary_recurring` to the settings type**

`src/lib/types.ts` — in `HouseholdSettings`:

```ts
export type HouseholdSettings = {
  household_id: string
  currency: string
  locale: string
  save_percent: number
  salary_recurring: boolean
}
```

- [ ] **Step 2: Thread `salary_recurring` through the settings update mutation**

`src/features/settings/useSettings.ts` — extend `useUpdateSettings`'s `mutationFn` input type:

```ts
export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      currency: string
      locale: string
      save_percent: number
      salary_recurring: boolean
    }) => {
      const householdId = await getHouseholdId(client)

      const { error } = await supabase
        .from('household_settings')
        .update({ ...input, updated_at: new Date().toISOString() })
        .eq('household_id', householdId)
      if (error) throw error
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: settingsKey })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['savings-balance'] })
    },
  })
}
```

- [ ] **Step 3: Rewrite `useSalary` to call the effective-salary RPC**

`src/features/settings/useSalary.ts` — replace the whole file:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { getHouseholdId } from '@/lib/useHouseholdId'
import type { MonthKey } from '@/lib/dates'

export const salaryKey = (month: MonthKey) => ['salary', month] as const

export type EffectiveSalary = {
  amountCents: number
  isInherited: boolean
  sourceMonth: MonthKey | null
}

/**
 * The salary this month resolves to: its own explicit entry if one exists,
 * otherwise (when carry-forward is on) the most recent earlier month's
 * entry, otherwise zero. See effective_salary_for_month in
 * supabase/migrations/0007_salary_recurring.sql for the exact rule.
 */
export function useSalary(month: MonthKey) {
  return useQuery({
    queryKey: salaryKey(month),
    queryFn: async (): Promise<EffectiveSalary> => {
      const { data, error } = await supabase.rpc('effective_salary_for_month', { p_month: month })
      if (error) throw error
      return {
        amountCents: data.amount_cents,
        isInherited: data.is_inherited,
        sourceMonth: data.source_month,
      }
    },
  })
}

export function useSetSalary() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ month, amountCents }: { month: MonthKey; amountCents: number }) => {
      const householdId = await getHouseholdId(client)

      const { error } = await supabase.from('monthly_salaries').upsert(
        {
          household_id: householdId,
          month,
          amount_cents: amountCents,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'household_id,month' },
      )
      if (error) throw error
    },
    onSuccess: (_data, { month }) => {
      client.invalidateQueries({ queryKey: salaryKey(month) })
      client.invalidateQueries({ queryKey: ['dashboard'] })
      client.invalidateQueries({ queryKey: ['savings-balance'] })
    },
  })
}
```

- [ ] **Step 4: Update SettingsPage to use the new shape and add the checkbox**

`src/features/settings/SettingsPage.tsx` — the destructured salary query result changes name and
shape (`data: effectiveSalary` instead of `data: salaryCents`), a new `salaryRecurring` state is
added alongside `currency`/`saveInput`, and a new "Carried forward" note appears. Replace the
whole file with:

```tsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount, formatMoney } from '@/lib/money'
import { monthLabel } from '@/lib/dates'
import { mapDbError } from '@/lib/dbError'
import { splitRemaining } from '@/domain/savings'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSettings, useUpdateSettings } from './useSettings'
import { useSalary, useSetSalary } from './useSalary'
import { ImportExportCard } from './ImportExportCard'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'SEK', 'AED']

export function SettingsPage() {
  const { month } = useMonthParam()
  const { user, signOut } = useAuth()

  const { data: settings, isLoading: settingsLoading, error: settingsErr } = useSettings()
  const { data: effectiveSalary, isLoading: salaryLoading, error: salaryErr } = useSalary(month)
  const updateSettings = useUpdateSettings()
  const setSalary = useSetSalary()

  const [salaryInput, setSalaryInput] = useState('')
  const [salaryError, setSalaryError] = useState<string | null>(null)

  const [currency, setCurrency] = useState('USD')
  const [saveInput, setSaveInput] = useState('60')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [salaryRecurring, setSalaryRecurring] = useState(false)

  useEffect(() => {
    if (effectiveSalary !== undefined) {
      setSalaryInput((effectiveSalary.amountCents / 100).toFixed(2))
    }
  }, [effectiveSalary])

  useEffect(() => {
    if (!settings) return
    setCurrency(settings.currency)
    setSaveInput(String(settings.save_percent))
    setSalaryRecurring(settings.salary_recurring)
    // Depend on the primitive fields, not the `settings` object itself: a
    // fresh query response (or, in tests, a mock factory) produces a new
    // object identity even when the values are unchanged, which would
    // otherwise reset in-progress edits on every unrelated re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.currency, settings?.save_percent, settings?.salary_recurring])

  if (settingsErr || salaryErr) {
    return <p role="alert" className="text-bad">Could not load settings.</p>
  }
  if (settingsLoading || salaryLoading || !settings) return <p className="text-muted">Loading…</p>

  const parsePercent = () => {
    // Order matters: `Number('')` is 0, not NaN, so the blank-check must come
    // before the numeric check — otherwise a cleared field silently validates
    // as a legitimate 0% and would save with no error shown.
    const raw = saveInput.trim()
    if (raw === '') throw new Error('Enter 0 to 100')
    const pct = Number(raw)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('Enter 0 to 100')
    // The column is an integer; round silently instead of rejecting would
    // change what the user typed without telling them, so reject instead.
    if (!Number.isInteger(pct)) throw new Error('Use a whole number')
    return pct
  }

  // The preview uses the salary alone — settings has no expense figure, and the
  // dashboard is where the live, spend-adjusted split lives.
  let previewPercent = settings.save_percent
  try {
    previewPercent = parsePercent()
  } catch {
    /* keep the last valid percentage while the field is mid-edit */
  }
  const preview = splitRemaining(effectiveSalary?.amountCents ?? 0, 0, previewPercent)

  const onSaveSalary = async () => {
    setSalaryError(null)
    try {
      const amountCents = parseAmount(salaryInput, currency)
      await setSalary.mutateAsync({ month, amountCents })
    } catch (err) {
      setSalaryError(err instanceof Error && err.message === 'Enter a valid amount'
        ? err.message
        : mapDbError(err))
    }
  }

  const onSaveSettings = async () => {
    setSaveError(null)
    try {
      const save_percent = parsePercent()
      await updateSettings.mutateAsync({
        currency,
        locale: settings.locale,
        save_percent,
        salary_recurring: salaryRecurring,
      })
    } catch (err) {
      setSaveError(err instanceof Error && err.message === 'Enter 0 to 100'
        ? err.message
        : mapDbError(err))
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">Settings</h1>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Income</h2>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={salaryRecurring}
            onChange={(e) => setSalaryRecurring(e.target.checked)}
          />
          Same salary for all months
        </label>
        <p className="-mt-2 text-xs text-muted">
          When checked, a month with no salary entered yet uses the most recent month's amount
          automatically, and the dashboard updates on its own. Entering an amount for a specific
          month (a raise, say) always applies from that month onward — nothing already recorded
          changes. This is saved with the settings below.
        </p>

        <Input
          label={`Salary for ${monthLabel(month)}`}
          inputMode="decimal"
          value={salaryInput}
          error={salaryError ?? undefined}
          onChange={(e) => setSalaryInput(e.target.value)}
        />
        {effectiveSalary?.isInherited && effectiveSalary.sourceMonth && (
          <p className="-mt-2 text-xs text-muted">
            Carried forward from {monthLabel(effectiveSalary.sourceMonth)}. Saving here sets this
            month's own amount and becomes what later months inherit from.
          </p>
        )}
        <p className="text-xs text-muted">Salary is set per month, so a raise only affects months after it.</p>
        <div>
          <Button onClick={onSaveSalary} disabled={setSalary.isPending}>
            Save salary
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Preferences</h2>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="currency" className="text-sm font-medium">Currency</label>
          <select
            id="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2.5"
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>{code}</option>
            ))}
          </select>
        </div>

        <Input
          label="Save percentage"
          type="number"
          min={0}
          max={100}
          value={saveInput}
          error={saveError ?? undefined}
          onChange={(e) => setSaveInput(e.target.value)}
        />
        <p className="-mt-2 text-xs text-muted">
          Of whatever is left each month, this share is earmarked for saving. Fun money gets the
          remaining <span data-testid="fun-percent">{100 - previewPercent}</span>%.
        </p>

        <div className="flex gap-6 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
          <span>
            Saving{' '}
            <span data-testid="save-preview" className="font-medium text-good">
              {formatMoney(preview.saveCents, currency, settings.locale)}
            </span>
          </span>
          <span>
            Fun{' '}
            <span data-testid="fun-preview" className="font-medium text-accent">
              {formatMoney(preview.funCents, currency, settings.locale)}
            </span>
          </span>
        </div>
        <p className="-mt-1 text-xs text-muted">
          Based on this month's salary before any spending. The dashboard shows the live split.
        </p>

        <div>
          <Button onClick={onSaveSettings} disabled={updateSettings.isPending}>
            Save settings
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Manage</h2>
        <Link to="/categories" className="text-sm text-accent">Categories</Link>
        <Link to="/recurring" className="text-sm text-accent">Recurring expenses</Link>
      </div>

      <ImportExportCard />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Account</h2>
        <p className="text-sm text-muted">{user?.email}</p>
        <div>
          <Button variant="secondary" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    </section>
  )
}
```

Note this imports `ImportExportCard` from `./ImportExportCard`, created in Task 8 — if executing
tasks in order, Task 6 will not compile stand-alone until Task 8 lands. If running each task's
build check strictly in isolation, temporarily comment out the `ImportExportCard` import and its
usage in this task's own verification step, then restore both when Task 8 adds the file. If tasks
run back-to-back in one session before any intermediate build check, no action is needed.

- [ ] **Step 5: Update `SettingsPage.test.tsx`'s existing mocks to match the new interface**

The 15 tests already in this file mock `useSalary` as `() => ({ data: 500000, ... })` (a bare
number) and mock `useSettings`'s data without `salary_recurring`. Both are now wrong shapes for
the rewritten `SettingsPage` — not because a new test is being added, but because the interface
these existing tests exercise changed underneath them. Update, without adding or removing any
`it(...)` block:

Change the `useSettings` mock's data object (`src/features/settings/SettingsPage.test.tsx:13`) to:

```ts
data: { household_id: 'h-1', currency: 'USD', locale: 'en-US', save_percent: 60, salary_recurring: false },
```

Change the `useSalary` mock (`src/features/settings/SettingsPage.test.tsx:20-23`) to:

```ts
vi.mock('./useSalary', () => ({
  useSalary: () => ({
    data: { amountCents: 500000, isInherited: false, sourceMonth: null },
    isLoading: false,
    error: null,
  }),
  useSetSalary: () => ({ mutateAsync: setSalary, isPending: false }),
}))
```

Add `salary_recurring: false` to every existing `updateSettings.toHaveBeenCalledWith({...})`
assertion — there are three: "saves the save percentage", "saves a save percentage of exactly 0",
and "saves a save percentage of exactly 100". Each becomes, for example:

```ts
expect(updateSettings).toHaveBeenCalledWith({
  currency: 'USD',
  locale: 'en-US',
  save_percent: 75,
  salary_recurring: false,
})
```

(keeping each test's own `save_percent` value — 75, 0, and 100 respectively — unchanged).

No other test in this file needs a code change: the salary-display and preview assertions
("shows the existing salary in major units", the save/fun preview tests, the percentage validation
tests) read the same values through the new mock shape and should pass exactly as before once the
mock's `data.amountCents` supplies what `data` used to supply directly.

- [ ] **Step 6: Verify**

Run: `npx tsc -b` — expected clean once `ImportExportCard` exists (see the note above if checking
this task in isolation before Task 8).
Run: `npm run test` — expected all 15 existing `SettingsPage` tests still passing (same count as
before this task), plus every other test file unchanged.
Run: `npm run test:db` — expected 70/70 unchanged.

Manual check: `npm run dev`, go to Settings, check "Same salary for all months," save. Switch to a
future month with no salary of its own — the input should show the current month's amount with a
"Carried forward from …" note beneath it, and the Dashboard for that month should already reflect
that same salary without visiting Settings first. Enter a different amount for that future month
and save — the note should disappear (this month now has its own explicit entry), and an even
later month should now carry forward from THIS one, not the original. Uncheck the box and confirm
a brand-new future month with nothing entered shows 0 again.

- [ ] **Step 7: Commit**

```bash
git add src/lib/types.ts src/features/settings/useSettings.ts src/features/settings/useSalary.ts src/features/settings/SettingsPage.tsx src/features/settings/SettingsPage.test.tsx
git commit -m "feat: add salary carry-forward toggle to settings"
```

---

## Task 7: Import/Export — SQL

**Files:**
- Create: `supabase/migrations/0008_import_export.sql`

**Interfaces:**
- Consumes: existing tables (`categories`, `recurring_rules`, `budgets`, `monthly_salaries`,
  `savings_entries`, `expenses`, `household_settings`)
- Produces: `import_household_data(payload jsonb) returns jsonb` with keys `categories_added`,
  `categories_skipped`, `recurring_rules_added`, `recurring_rules_skipped`, `budgets_added`,
  `budgets_skipped`, `monthly_salaries_added`, `monthly_salaries_skipped`, `expenses_added`,
  `settings_updated` — this exact shape is what Task 8's `ImportSummary` type and UI render

- [ ] **Step 1: Write the migration**

`supabase/migrations/0008_import_export.sql`:

```sql
-- Restores a JSON backup produced by the client-side export into the calling
-- user's household. Runs as one implicit transaction: an uncaught error at
-- any point (a malformed row, a bad cast) aborts the whole call and rolls
-- back everything already inserted in it — there is no partial-import state.
--
-- Categories are matched by name (case-insensitive, live rows only) and
-- resolved to an id map; every later table's category_id reference goes
-- through that map, never the file's original UUIDs, since those belong to
-- a different household's rows. Recurring rules, budgets, and monthly
-- salaries are inserted only if nothing already matches; expenses have no
-- natural key to deduplicate against, so they are always inserted, and
-- importing the same backup twice will duplicate them — documented in the
-- Settings UI, not a defect. Imported expenses do not attempt to relink to a
-- recurring rule (recurring_rule_id stays null) — reconstructing that link
-- would need a second id map for rules whose own id may have changed on
-- import, for no real benefit to a backup-restore use case.
create or replace function public.import_household_data(payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  hid uuid;
  cat_id_map jsonb := '{}'::jsonb;
  rec jsonb;
  new_cat_id uuid;
  mapped_category uuid;
  categories_added int := 0;
  categories_skipped int := 0;
  rules_added int := 0;
  rules_skipped int := 0;
  budgets_added int := 0;
  budgets_skipped int := 0;
  salaries_added int := 0;
  salaries_skipped int := 0;
  expenses_added int := 0;
  settings_updated boolean := false;
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
  if hid is null then
    raise exception 'No household found for the current user.';
  end if;

  -- 1. Categories: match live rows by name, else insert. Build the id map
  -- every later table's category_id looks up.
  for rec in select * from jsonb_array_elements(coalesce(payload->'categories', '[]'::jsonb))
  loop
    select id into new_cat_id
    from categories
    where household_id = hid
      and archived_at is null
      and lower(name) = lower(rec->>'name');

    if new_cat_id is null then
      insert into categories (household_id, name, color)
      values (hid, rec->>'name', coalesce(rec->>'color', '#3b6ef6'))
      returning id into new_cat_id;
      categories_added := categories_added + 1;
    else
      categories_skipped := categories_skipped + 1;
    end if;

    cat_id_map := cat_id_map || jsonb_build_object(rec->>'id', new_cat_id::text);
  end loop;

  -- 2. Recurring rules: remap category, match on (category, label, amount, day).
  for rec in select * from jsonb_array_elements(coalesce(payload->'recurring_rules', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    if exists (
      select 1 from recurring_rules
      where household_id = hid
        and category_id = mapped_category
        and label = rec->>'label'
        and amount_cents = (rec->>'amount_cents')::bigint
        and day_of_month = (rec->>'day_of_month')::int
    ) then
      rules_skipped := rules_skipped + 1;
    else
      insert into recurring_rules
        (household_id, category_id, label, amount_cents, day_of_month, start_month, end_month, is_active)
      values (
        hid,
        mapped_category,
        rec->>'label',
        (rec->>'amount_cents')::bigint,
        (rec->>'day_of_month')::int,
        (rec->>'start_month')::date,
        nullif(rec->>'end_month', '')::date,
        coalesce((rec->>'is_active')::boolean, true)
      );
      rules_added := rules_added + 1;
    end if;
  end loop;

  -- 3. Budgets: remap category, rely on the table's own (household_id, category_id, month) uniqueness.
  for rec in select * from jsonb_array_elements(coalesce(payload->'budgets', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    insert into budgets (household_id, category_id, month, amount_cents)
    values (hid, mapped_category, (rec->>'month')::date, (rec->>'amount_cents')::bigint)
    on conflict (household_id, category_id, month) do nothing;

    if found then
      budgets_added := budgets_added + 1;
    else
      budgets_skipped := budgets_skipped + 1;
    end if;
  end loop;

  -- 4. Monthly salaries: rely on the table's own (household_id, month) uniqueness.
  for rec in select * from jsonb_array_elements(coalesce(payload->'monthly_salaries', '[]'::jsonb))
  loop
    insert into monthly_salaries (household_id, month, amount_cents)
    values (hid, (rec->>'month')::date, (rec->>'amount_cents')::bigint)
    on conflict (household_id, month) do nothing;

    if found then
      salaries_added := salaries_added + 1;
    else
      salaries_skipped := salaries_skipped + 1;
    end if;
  end loop;

  -- 5. Household settings: only if this household is still at the untouched
  -- defaults — this is closer to "restore a blank slate" than "overwrite my
  -- configured preferences."
  if payload ? 'household_settings' then
    update household_settings
    set currency = coalesce(payload->'household_settings'->>'currency', currency),
        locale = coalesce(payload->'household_settings'->>'locale', locale),
        save_percent = coalesce((payload->'household_settings'->>'save_percent')::int, save_percent),
        salary_recurring = coalesce((payload->'household_settings'->>'salary_recurring')::boolean, salary_recurring),
        updated_at = now()
    where household_id = hid
      and currency = 'USD' and locale = 'en-US' and save_percent = 60 and salary_recurring = false;

    settings_updated := found;
  end if;

  -- 6. Expenses: inserted unconditionally, no natural key to deduplicate against.
  for rec in select * from jsonb_array_elements(coalesce(payload->'expenses', '[]'::jsonb))
  loop
    mapped_category := (cat_id_map ->> (rec->>'category_id'))::uuid;
    if mapped_category is null then
      continue;
    end if;

    insert into expenses (household_id, category_id, amount_cents, occurred_on, note)
    values (hid, mapped_category, (rec->>'amount_cents')::bigint, (rec->>'occurred_on')::date, rec->>'note');
    expenses_added := expenses_added + 1;
  end loop;

  return jsonb_build_object(
    'categories_added', categories_added,
    'categories_skipped', categories_skipped,
    'recurring_rules_added', rules_added,
    'recurring_rules_skipped', rules_skipped,
    'budgets_added', budgets_added,
    'budgets_skipped', budgets_skipped,
    'monthly_salaries_added', salaries_added,
    'monthly_salaries_skipped', salaries_skipped,
    'expenses_added', expenses_added,
    'settings_updated', settings_updated
  );
end;
$$;
```

- [ ] **Step 2: Apply and verify against the existing suite**

```bash
npx supabase db reset
npm run test:db
```

Expected: all five migrations apply, existing 70 pgTAP assertions still pass unchanged (nothing
existing changed shape or behavior).

- [ ] **Step 3: Manual round-trip check**

As a signed-in user with some real data (categories, a recurring rule, a budget, a salary, a few
expenses), call the function directly with a small hand-built payload mirroring what Task 8's
export will produce, e.g.:

```sql
select public.import_household_data('{
  "categories": [{"id": "00000000-0000-0000-0000-000000000001", "name": "Groceries", "color": "#12a150"}],
  "monthly_salaries": [{"month": "2026-09-01", "amount_cents": 500000}]
}'::jsonb);
```

Expect a summary with `categories_skipped: 1` (an existing "Groceries" already matches) and
`monthly_salaries_added: 1` (assuming no September salary exists yet). Re-run the exact same call —
expect `monthly_salaries_skipped: 1` the second time. Then try a deliberately malformed payload
(e.g. `{"expenses": [{"amount_cents": "not-a-number"}]}`) and confirm it raises an error and that
nothing from that call was left behind (query `expenses` before and after — count unchanged).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0008_import_export.sql
git commit -m "feat: add import_household_data for JSON backup restore"
```

---

## Task 8: Import/Export — client and Settings UI

**Files:**
- Create: `src/features/settings/useHouseholdExport.ts`
- Create: `src/features/settings/useHouseholdImport.ts`
- Create: `src/features/settings/ImportExportCard.tsx`

**Interfaces:**
- Consumes: `import_household_data` RPC (Task 7), `mapDbError` from `@/lib/dbError`, `todayISO`
  from `@/lib/dates`
- Produces: `<ImportExportCard />`, imported into `SettingsPage.tsx` by Task 6 (already wired
  there — this task only needs to make that import resolve)

- [ ] **Step 1: Export — gather every household table client-side and download as JSON**

`src/features/settings/useHouseholdExport.ts`:

```ts
import { supabase } from '@/lib/supabase'
import { todayISO } from '@/lib/dates'

const TABLES = ['categories', 'recurring_rules', 'budgets', 'monthly_salaries', 'savings_entries', 'expenses'] as const

/**
 * Every query here is scoped to the caller's own household by RLS — no
 * explicit household_id filter is needed client-side. Rows keep their
 * original ids/household_id in the file; import discards and remaps both.
 */
export async function exportHouseholdData(): Promise<void> {
  const [settingsRes, ...tableResults] = await Promise.all([
    supabase.from('household_settings').select('currency, locale, save_percent, salary_recurring').single(),
    ...TABLES.map((table) => supabase.from(table).select('*')),
  ])

  if (settingsRes.error) throw settingsRes.error
  for (const result of tableResults) {
    if (result.error) throw result.error
  }

  const payload: Record<string, unknown> = {
    version: 1,
    exported_at: new Date().toISOString(),
    household_settings: settingsRes.data,
  }
  TABLES.forEach((table, i) => {
    payload[table] = tableResults[i].data
  })

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `expenses-manager-backup-${todayISO()}.json`
  link.click()
  URL.revokeObjectURL(url)
}
```

- [ ] **Step 2: Import mutation hook**

`src/features/settings/useHouseholdImport.ts`:

```ts
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

export type ImportSummary = {
  categories_added: number
  categories_skipped: number
  recurring_rules_added: number
  recurring_rules_skipped: number
  budgets_added: number
  budgets_skipped: number
  monthly_salaries_added: number
  monthly_salaries_skipped: number
  expenses_added: number
  settings_updated: boolean
}

export function useImportHouseholdData() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (payload: unknown): Promise<ImportSummary> => {
      const { data, error } = await supabase.rpc('import_household_data', { payload })
      if (error) throw error
      return data as ImportSummary
    },
    onSuccess: () => {
      // A restored backup can touch every table this app reads from, so
      // clear everything rather than invalidating each key individually.
      client.invalidateQueries()
    },
  })
}
```

- [ ] **Step 3: Settings UI card**

`src/features/settings/ImportExportCard.tsx`:

```tsx
import { useRef, useState, type ChangeEvent } from 'react'
import { Button } from '@/components/Button'
import { mapDbError } from '@/lib/dbError'
import { exportHouseholdData } from './useHouseholdExport'
import { useImportHouseholdData, type ImportSummary } from './useHouseholdImport'

export function ImportExportCard() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importData = useImportHouseholdData()
  const [importError, setImportError] = useState<string | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [summary, setSummary] = useState<ImportSummary | null>(null)

  const onExport = async () => {
    setExportError(null)
    try {
      await exportHouseholdData()
    } catch (err) {
      setExportError(mapDbError(err))
    }
  }

  const onFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setImportError(null)
    setSummary(null)

    let payload: unknown
    try {
      payload = JSON.parse(await file.text())
    } catch {
      setImportError('That file is not valid JSON.')
      return
    }

    try {
      const result = await importData.mutateAsync(payload)
      setSummary(result)
    } catch (err) {
      setImportError(mapDbError(err))
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Backup</h2>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onExport}>Export as JSON</Button>
        <Button
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={importData.isPending}
        >
          Import from JSON
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={onFileSelected}
          className="hidden"
        />
      </div>

      <p className="text-xs text-muted">
        Importing adds anything new from the file and skips categories, recurring rules, budgets,
        and salaries that already match what you have. Expenses have no way to detect a duplicate,
        so importing the same backup twice adds its expenses twice.
      </p>

      {exportError && <p role="alert" className="text-sm text-bad">{exportError}</p>}
      {importError && <p role="alert" className="text-sm text-bad">{importError}</p>}

      {summary && (
        <ul className="text-xs text-muted">
          <li>{summary.categories_added} categories added, {summary.categories_skipped} already existed</li>
          <li>{summary.recurring_rules_added} recurring rules added, {summary.recurring_rules_skipped} already existed</li>
          <li>{summary.budgets_added} budgets added, {summary.budgets_skipped} already existed</li>
          <li>{summary.monthly_salaries_added} monthly salaries added, {summary.monthly_salaries_skipped} already existed</li>
          <li>{summary.expenses_added} expenses added</li>
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Verify**

Run: `npx tsc -b` — expected clean, and this is also what resolves Task 6's `ImportExportCard`
import if it was left commented out earlier.
Run: `npm run test` and `npm run test:db` — expected unchanged pass counts (214+ Vitest, 70 pgTAP).

Manual check: `npm run dev`, go to Settings, click "Export as JSON" — a file should download.
Open it and confirm it contains your categories/expenses/etc. Click "Import from JSON" and select
that same file back — the summary should show everything as "already existed" / 0 added, except
expenses, which should show the same count added again (the documented duplicate-expenses
behavior). Try importing a hand-edited copy of the file with one new category added — the summary
should show exactly 1 category added and everything else unchanged. Try selecting a non-JSON file
— expect the "not valid JSON" message with no network call.

- [ ] **Step 5: Commit**

```bash
git add src/features/settings/useHouseholdExport.ts src/features/settings/useHouseholdImport.ts src/features/settings/ImportExportCard.tsx
git commit -m "feat: add JSON export and import for household data"
```

---

## Final verification

After all eight tasks:

```bash
npx tsc -b
npm run test
npm run test:db
rm -rf dist && npm run build
```

Expected: clean typecheck, unchanged Vitest/pgTAP pass counts (no new automated tests were added
per the spec), and a successful production build. Then walk through all five features manually
end to end as described in each task's manual check, in one sitting, on the running dev server.
