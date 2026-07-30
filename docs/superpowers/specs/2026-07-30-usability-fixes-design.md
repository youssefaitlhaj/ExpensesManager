# Usability Fixes — Design Spec

Date: 2026-07-30
Status: Approved

## Problem

Five independent gaps found while using the built app: destructive actions have no confirmation,
the selected month resets when switching sections, category colors are limited to 8 presets with
no custom option, salary must be re-entered every month even when it never changes, and there is
no way to back up or move data in or out of the app.

## Decisions

| Area | Decision |
|---|---|
| Delete confirmations | A confirm dialog before every true delete: expenses, recurring rules, savings entries |
| Month persistence | Every nav link carries the current `?month=` forward, so switching sections keeps the selected month |
| Category color | Keep the 8 preset swatches, add a native color picker for any custom color, one shared value |
| Salary carry-forward | A per-household toggle; months with no explicit entry inherit the most recent earlier month's salary |
| Import / Export | A full JSON backup of one household's data, merge-and-skip-duplicates on import |

## 1. Delete confirmations

**Scope**: `ExpenseList` (expense rows), `RecurringPage` (rule rows), `SavingsPage` (entry rows).
Categories use archive, not delete, and budgets clear via a blank field — neither is in scope.

Each delete button gets a `window.confirm()` guard naming the specific item ("Delete this
expense? — Groceries, $42.50" / "Delete the recurring rule 'Rent'?" / "Delete this savings entry?
— Bonus, +$1,000.00") before the existing mutation fires. No new component: this is a one-line
guard added at each of the three call sites, consistent with how the app already favors small,
targeted fixes over shared abstractions where the logic itself is trivial.

## 2. Month persists across navigation

Today `AppShell`'s `NAV` array holds plain paths (`/expenses`, `/budgets`, ...), so a `NavLink`
click drops whatever `?month=` was in the URL. The fix reads the current month once (via
`useMonthParam`, already used everywhere else) and appends it to every nav link's `to` prop, for
both the desktop sidebar and the mobile tab bar. Only month-scoped routes need it — `/categories`
carries no month regardless, since that page was never month-scoped.

## 3. Category color: presets plus a custom picker

`CategoryForm` keeps its existing 8-swatch row exactly as-is, and adds a native
`<input type="color">` beside it, both bound to the same `color` state value. Clicking a swatch
sets `color` to that swatch's hex; using the picker sets it to whatever was chosen; the preview
ring shows whichever was touched last. No new dependency — this is the browser's own picker.

## 4. Salary carry-forward

`household_settings` gains one column: `salary_recurring boolean not null default false`. A month's
effective salary becomes:

```
effective_salary(month M) =
    this month's monthly_salaries row, if one exists
    else, if salary_recurring is true, the most recent monthly_salaries row at or before M
    else 0
```

This is computed live wherever salary is read (the `month_dashboard` RPC, and the Settings page's
own display) — no new rows are written on a month's behalf. Editing a specific month's salary
always writes that month's own explicit row (today's existing upsert, unchanged), so a raise
starting in a future month becomes the new baseline every month after it inherits from, while every
month already recorded keeps exactly what was recorded. Turning `salary_recurring` off only stops
new, unentered months from inheriting — it deletes nothing and changes no existing row.

Settings UI: the recurring checkbox sits above the salary field. When it's checked and the viewed
month has no explicit row, the field shows the inherited amount as a placeholder with a one-line
note ("Carried forward from <month>") and remains editable — editing it creates that month's own
row per the rule above. When unchecked, the field behaves exactly as it does today.

## 5. Import / Export JSON

**Export** — client-side, no new backend. One button on the Settings page gathers, for the
signed-in household: `categories`, `expenses`, `recurring_rules`, `budgets`, `monthly_salaries`,
`savings_entries`, and `household_settings` (currency, locale, `save_percent`,
`salary_recurring`), each already scoped to the caller's household by RLS. Serializes to one JSON
file (`expenses-manager-backup-<date>.json`) and triggers a browser download. Every row keeps its
original UUIDs and its `household_id` in the export — those get discarded and remapped on import,
not reused verbatim.

**Import** — a single `security invoker` SQL function, `import_household_data(payload jsonb)
returns jsonb`, invoked once from a new Settings-page file picker. Runs as one Postgres
transaction — any malformed row anywhere in the payload rolls back the entire import, so a
partially-bad file changes nothing. Processes tables in dependency order:

1. **Categories** — for each, insert if no live category with that name exists in the household;
   otherwise resolve to the existing category's id. Build an old-id → new-id map from this pass;
   every later table's `category_id` references go through this map, never the file's original
   UUIDs, since those belong to a different household.
2. **Recurring rules** — category references remapped per above, then matched on
   `(category_id, label, amount_cents, day_of_month)` — including the remapped category, so two
   rules with the same label/amount/day but different categories are correctly treated as
   distinct rather than colliding; insert if no match, otherwise skip.
3. **Budgets** — matched on the database's own `(category_id, month)` uniqueness (post-remap);
   insert-or-skip accordingly.
4. **Monthly salaries** — matched on the database's own `(month)` uniqueness; insert-or-skip.
5. **Household settings** — merged field-by-field (currency, locale, `save_percent`,
   `salary_recurring`) only if the household's settings are still at their untouched defaults;
   otherwise left alone, since this is closer to "restore a blank slate" than "overwrite my
   configured preferences."
6. **Expenses** — inserted as new rows unconditionally; there is no natural key to deduplicate an
   expense against, so importing the same backup twice creates duplicate expenses. This is a
   documented limitation, not a defect, and the Import button's confirmation text says so.

The function returns a small summary (`{categories_added, categories_skipped, expenses_added,
...}`) that the UI renders as a one-line result per table, so an import's effect is visible rather
than silent.

## Error handling

- A malformed or non-JSON file is rejected client-side (parse failure) before any network call.
- The confirm dialogs use the browser's native `confirm()` — no new modal component, consistent
  with treating this as a guard rather than a feature.
- Import failures (a rolled-back transaction) surface the database's error message inline via the
  existing `mapDbError` helper, exactly like every other mutation in the app.

## Testing

- Vitest/RTL: each of the three delete guards (confirm called, mutation fires only when confirmed
  and true is returned, mutation does NOT fire when the confirm is dismissed).
- Vitest/RTL: nav links carry `?month=` for month-scoped routes, and omit it for `/categories`.
- Vitest/RTL: `CategoryForm` — clicking a swatch sets the color; using the native picker sets the
  color; the last one touched wins.
- Domain test for `effective_salary`-equivalent logic (a small pure helper mirroring the RPC's
  fallback rule, the same "implemented in SQL and TypeScript, pinned by a parity test" pattern
  already used for the save/fun split), plus a pgTAP test proving the RPC itself falls back
  correctly and that an explicit future entry becomes the new baseline for months after it.
- pgTAP for `import_household_data`: a full round-trip (export then import into a fresh household)
  reproduces the same categories/rules/budgets/salaries with no duplicates; importing twice does
  not duplicate anything except expenses (documented); a deliberately malformed payload rolls back
  cleanly with no partial rows left behind.

## Out of scope

Import/export of `savings_entries`' relationship to accrual history beyond what's already in the
table (no separate reconciliation), any file format besides JSON, scheduled/automatic backups, and
a settings-conflict merge UI for household_settings beyond the "only if untouched" rule above.
