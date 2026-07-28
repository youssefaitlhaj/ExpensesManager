# ExpensesManager Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an installable PWA that tracks a monthly salary, categorized expenses, recurring fixed costs, and per-category budgets, opening to a dashboard with burn rate and a category breakdown.

**Architecture:** A login-gated React SPA talks directly to Supabase Postgres. Row Level Security enforces per-row authorization in the database, so there is no API server. Two SQL functions carry the load: `ensure_recurring_materialized` generates recurring expenses idempotently, and `month_dashboard` returns the entire dashboard in one round trip. Pure calculation logic lives in `src/domain/` with no React and no network.

**Tech Stack:** React 19, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query, Recharts, react-hook-form + zod, vite-plugin-pwa, Supabase (Postgres + Auth + RLS), Vitest + React Testing Library, pgTAP.

**Spec:** `docs/superpowers/specs/2026-07-26-expenses-manager-design.md`

## Global Constraints

- Money is stored and computed as **integer minor units** (`bigint` cents). Never floats. All parsing, arithmetic, and formatting goes through `src/lib/money.ts`.
- Every domain table carries `household_id uuid not null` with an RLS policy of the form `household_id in (select household_id from household_members where user_id = auth.uid())`.
- Months are represented everywhere as a `YYYY-MM-01` string (client) / `date` on day 1 (database). Never a bare `YYYY-MM`.
- `recurring_rules.day_of_month` is constrained to 1–28 so every rule lands in every month with no clamping logic.
- Single currency, calendar months. No multi-currency conversion anywhere.
- **The save/fun split is the app's central model.** Remaining = salary − spent; saving =
  `save_percent`% of remaining; fun = the rest. Both are live recommendations that shrink as
  spending rises, never fixed budgets. Fun absorbs the rounding leftover so the two always sum
  to the remainder. Default `save_percent` is **60**.
- **Any mutation that invalidates `['dashboard']` must also invalidate `['savings-balance']`.**
  Expenses, salary, recurring rules, and settings all feed the running balance.
- Writes require connectivity. There is no offline write queue.

### Shared helpers — these OVERRIDE any inline version shown in a task below

Task 8 extracted two helpers after review found the inline versions would be copied five
times. Later task code blocks may still show the old inline shape; **the helpers win**.

- **`getHouseholdId(queryClient)` from `@/lib/useHouseholdId`** — returns the caller's
  household id, cached for the session (`staleTime: Infinity`), so repeat mutations cost no
  round trip. There is also a `useHouseholdId()` hook for components. **Never re-query
  `household_members` inline in a feature hook.** Inside a `mutationFn`, get the client with
  `useQueryClient()` in the hook body and call `getHouseholdId(queryClient)`.
- **`mapDbError(err, overrides?)` from `@/lib/dbError`** — maps Postgres `23505`, `23503`,
  `23514`, and `42501` to user-facing English, with per-code overrides for context-specific
  wording. **Never hand-roll error-code mapping in a form.** Example:
  `setServerError(mapDbError(err, { '23505': 'A category with that name already exists' }))`
- **Never send `created_by` or `created_at` in any insert or update.** A database trigger
  force-sets both and silently overwrites client values. Any task code below that passes
  `created_by` is stale — drop that field.
- `AuthProvider` clears the whole query cache on sign-out and on a changed user id, so
  cached data never crosses users in one tab.
- TDD: every task writes a failing test first, watches it fail, then implements.
- Commit at the end of every task.

---

## File Structure

```
src/
  main.tsx                  App bootstrap, providers, router mount
  App.tsx                   Route table
  lib/
    supabase.ts             Supabase client singleton
    money.ts                parse / format / arithmetic on cents
    dates.ts                month-key helpers
    queryClient.ts          TanStack Query configuration
    types.ts                Database row types
  domain/
    savings.ts              the save/fun split of what remains
    burnRate.ts             burn rate, safe-per-day, projection
    budgetStatus.ts         budget thresholds
  components/
    Button.tsx  Input.tsx  Sheet.tsx  Money.tsx  EmptyState.tsx
    AppShell.tsx            nav chrome, offline banner
    MonthSwitcher.tsx
  features/
    auth/       AuthProvider.tsx  LoginPage.tsx  RequireAuth.tsx
    dashboard/  DashboardPage.tsx SummaryCard.tsx BurnRateCard.tsx
                CategoryDonut.tsx BudgetBars.tsx SavingsBalanceCard.tsx
                useMonthDashboard.ts
    categories/ CategoriesPage.tsx CategoryForm.tsx useCategories.ts
    settings/   SettingsPage.tsx useSettings.ts useSalary.ts
    expenses/   ExpensesPage.tsx ExpenseList.tsx ExpenseForm.tsx useExpenses.ts
    recurring/  RecurringPage.tsx RecurringForm.tsx useRecurringRules.ts
    budgets/    BudgetsPage.tsx useBudgets.ts
    savings/    SavingsPage.tsx SavingsEntryForm.tsx useSavingsEntries.ts
                useSavingsBalance.ts
supabase/
  migrations/   0001_schema.sql 0002_rls.sql 0003_new_user.sql 0004_rpc.sql
  tests/        rls_test.sql recurring_test.sql dashboard_test.sql savings_test.sql
```

Each feature folder owns its queries and components. Nothing outside a feature imports its internals.

---

## Task 1: Scaffold the project

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `tailwind.config.js`, `postcss.config.js`, `.env.example`, `.gitignore`, `README.md`, `vitest.setup.ts`
- Test: `src/smoke.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces: a working `npm run dev` / `npm run test` / `npm run build`; the `@/` path alias resolving to `src/`

- [ ] **Step 1: Create the Vite project in place**

```bash
cd /Users/youssefaitlhaj/Projects/ExpensesManager
npm create vite@latest . -- --template react-ts
npm install
```

Answer "yes" if it asks about the non-empty directory — `docs/` and `.git/` must survive. Verify with `ls docs` afterwards.

- [ ] **Step 2: Install runtime and dev dependencies**

```bash
npm install @supabase/supabase-js @tanstack/react-query react-router-dom recharts react-hook-form zod @hookform/resolvers
npm install -D tailwindcss@3 postcss autoprefixer vitest @vitest/coverage-v8 jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom vite-plugin-pwa
npx tailwindcss init -p
```

- [ ] **Step 3: Configure Tailwind**

`tailwind.config.js`:

```js
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#12151c',
        surface: '#ffffff',
        muted: '#6b7280',
        accent: '#3b6ef6',
        good: '#12a150',
        warn: '#d98b0b',
        bad: '#d4344a',
      },
    },
  },
  plugins: [],
}
```

Replace the whole of `src/index.css` with:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root { color-scheme: light; }

body {
  @apply bg-slate-50 text-ink antialiased;
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
}
```

- [ ] **Step 4: Configure Vite and Vitest**

`vite.config.ts`:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
  },
})
```

`vitest.setup.ts`:

```ts
import '@testing-library/jest-dom/vitest'
```

Add to `tsconfig.json` under `compilerOptions`:

```json
"baseUrl": ".",
"paths": { "@/*": ["./src/*"] },
"types": ["vitest/globals", "@testing-library/jest-dom"]
```

Add to `package.json` scripts:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:db": "supabase test db"
```

- [ ] **Step 5: Write a smoke test**

`src/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest'

describe('toolchain', () => {
  it('runs tests', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Step 6: Run the test suite**

Run: `npm run test`
Expected: PASS, 1 test.

- [ ] **Step 7: Add env template and gitignore entries**

`.env.example`:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Append to `.gitignore`:

```
.env
.env.local
coverage/
supabase/.temp/
```

- [ ] **Step 8: Write the README**

`README.md`:

```markdown
# ExpensesManager

A PWA for tracking a monthly salary, categorized expenses, recurring fixed costs,
and per-category budgets, with a burn-rate dashboard.

See `docs/superpowers/specs/2026-07-26-expenses-manager-design.md` for the design.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in your Supabase project URL and anon key.
3. `npm run dev`

## Local database

Requires the Supabase CLI.

    supabase start
    supabase db reset      # applies migrations
    npm run test:db        # runs pgTAP tests

## Scripts

- `npm run dev` — dev server
- `npm run test` — Vitest suite
- `npm run test:db` — pgTAP database tests
- `npm run build && npm run preview` — production build
```

- [ ] **Step 9: Verify the build**

Run: `npm run build`
Expected: build succeeds, `dist/` produced.

- [ ] **Step 10: Commit**

```bash
git add -A
git commit -m "chore: scaffold Vite + React + TS + Tailwind + Vitest"
```

---

## Task 2: Money and date primitives

**Files:**
- Create: `src/lib/money.ts`, `src/lib/dates.ts`
- Test: `src/lib/money.test.ts`, `src/lib/dates.test.ts`
- Delete: `src/smoke.test.ts`

**Interfaces:**
- Consumes: nothing
- Produces:
  - `parseAmount(input: string): number` — major-unit string to integer cents, throws `Error` on invalid input
  - `formatMoney(cents: number, currency: string, locale?: string): string`
  - `sumCents(values: number[]): number`
  - `percentOf(part: number, whole: number): number` — 0 when `whole <= 0`
  - `type MonthKey = string` — `'YYYY-MM-01'`
  - `toMonthKey(d: Date): MonthKey`
  - `currentMonthKey(now?: Date): MonthKey`
  - `addMonths(month: MonthKey, delta: number): MonthKey`
  - `daysInMonth(month: MonthKey): number`
  - `monthLabel(month: MonthKey, locale?: string): string`
  - `isSameMonth(month: MonthKey, d: Date): boolean`
  - `todayISO(now?: Date): string` — `'YYYY-MM-DD'`

- [ ] **Step 1: Write the failing money tests**

`src/lib/money.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseAmount, formatMoney, sumCents, percentOf } from './money'

describe('parseAmount', () => {
  it('parses whole numbers to cents', () => {
    expect(parseAmount('42')).toBe(4200)
  })

  it('parses two decimal places', () => {
    expect(parseAmount('42.50')).toBe(4250)
  })

  it('parses one decimal place', () => {
    expect(parseAmount('42.5')).toBe(4250)
  })

  it('accepts a comma as the decimal separator', () => {
    expect(parseAmount('42,50')).toBe(4250)
  })

  it('ignores surrounding whitespace', () => {
    expect(parseAmount('  7.25  ')).toBe(725)
  })

  it('rounds beyond two decimals rather than truncating', () => {
    expect(parseAmount('0.005')).toBe(1)
    expect(parseAmount('0.004')).toBe(0)
  })

  it('does not lose precision on values that float math mangles', () => {
    expect(parseAmount('1.15')).toBe(115)
    expect(parseAmount('8.35')).toBe(835)
  })

  it('rejects empty input', () => {
    expect(() => parseAmount('')).toThrow('Enter an amount')
  })

  it('rejects non-numeric input', () => {
    expect(() => parseAmount('abc')).toThrow('Enter a valid amount')
  })

  it('rejects negative amounts', () => {
    expect(() => parseAmount('-5')).toThrow('Amount must be positive')
  })
})

describe('formatMoney', () => {
  it('formats cents as major units with the currency', () => {
    expect(formatMoney(4250, 'USD', 'en-US')).toBe('$42.50')
  })

  it('formats zero', () => {
    expect(formatMoney(0, 'USD', 'en-US')).toBe('$0.00')
  })

  it('formats negative values', () => {
    expect(formatMoney(-4250, 'USD', 'en-US')).toBe('-$42.50')
  })
})

describe('sumCents', () => {
  it('sums an empty list to zero', () => {
    expect(sumCents([])).toBe(0)
  })

  it('sums integer cents exactly', () => {
    expect(sumCents([115, 835, 1])).toBe(951)
  })
})

describe('percentOf', () => {
  it('computes a percentage', () => {
    expect(percentOf(50, 200)).toBe(25)
  })

  it('returns 0 when the whole is zero', () => {
    expect(percentOf(50, 0)).toBe(0)
  })

  it('returns 0 when the whole is negative', () => {
    expect(percentOf(50, -10)).toBe(0)
  })
})
```

- [ ] **Step 2: Run the money tests to verify they fail**

Run: `npx vitest run src/lib/money.test.ts`
Expected: FAIL — cannot resolve `./money`.

- [ ] **Step 3: Implement money.ts**

`src/lib/money.ts`:

```ts
/**
 * All money in this app is integer minor units (cents). This module is the only
 * place that converts to and from the major-unit strings users type and read.
 */

export function parseAmount(input: string): number {
  const trimmed = input.trim()
  if (trimmed === '') throw new Error('Enter an amount')

  const normalized = trimmed.replace(',', '.')
  if (!/^-?\d*\.?\d+$/.test(normalized)) throw new Error('Enter a valid amount')

  const value = Number(normalized)
  if (!Number.isFinite(value)) throw new Error('Enter a valid amount')
  if (value < 0) throw new Error('Amount must be positive')

  // Round in string space first: Number('0.005') * 100 is 0.4999... in binary float.
  return Math.round(Number((value * 100).toFixed(4)))
}

export function formatMoney(cents: number, currency: string, locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).format(cents / 100)
}

export function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0
  return (part / whole) * 100
}
```

- [ ] **Step 4: Run the money tests to verify they pass**

Run: `npx vitest run src/lib/money.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing date tests**

`src/lib/dates.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  toMonthKey,
  currentMonthKey,
  addMonths,
  daysInMonth,
  monthLabel,
  isSameMonth,
  todayISO,
} from './dates'

describe('toMonthKey', () => {
  it('returns the first day of the month', () => {
    expect(toMonthKey(new Date(2026, 6, 26))).toBe('2026-07-01')
  })

  it('zero-pads single-digit months', () => {
    expect(toMonthKey(new Date(2026, 0, 5))).toBe('2026-01-01')
  })
})

describe('currentMonthKey', () => {
  it('uses the supplied date', () => {
    expect(currentMonthKey(new Date(2026, 11, 31))).toBe('2026-12-01')
  })
})

describe('addMonths', () => {
  it('moves forward within a year', () => {
    expect(addMonths('2026-07-01', 1)).toBe('2026-08-01')
  })

  it('rolls over the year boundary going forward', () => {
    expect(addMonths('2026-12-01', 1)).toBe('2027-01-01')
  })

  it('rolls over the year boundary going backward', () => {
    expect(addMonths('2026-01-01', -1)).toBe('2025-12-01')
  })

  it('handles multi-month jumps', () => {
    expect(addMonths('2026-07-01', -7)).toBe('2025-12-01')
  })
})

describe('daysInMonth', () => {
  it('counts a 31-day month', () => {
    expect(daysInMonth('2026-07-01')).toBe(31)
  })

  it('counts a 30-day month', () => {
    expect(daysInMonth('2026-06-01')).toBe(30)
  })

  it('counts a non-leap February', () => {
    expect(daysInMonth('2026-02-01')).toBe(28)
  })

  it('counts a leap February', () => {
    expect(daysInMonth('2028-02-01')).toBe(29)
  })
})

describe('monthLabel', () => {
  it('renders a human-readable label', () => {
    expect(monthLabel('2026-07-01', 'en-US')).toBe('July 2026')
  })
})

describe('isSameMonth', () => {
  it('is true within the month', () => {
    expect(isSameMonth('2026-07-01', new Date(2026, 6, 26))).toBe(true)
  })

  it('is false in another month', () => {
    expect(isSameMonth('2026-07-01', new Date(2026, 7, 1))).toBe(false)
  })
})

describe('todayISO', () => {
  it('formats a local date without timezone drift', () => {
    expect(todayISO(new Date(2026, 6, 5))).toBe('2026-07-05')
  })
})
```

- [ ] **Step 6: Run the date tests to verify they fail**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: FAIL — cannot resolve `./dates`.

- [ ] **Step 7: Implement dates.ts**

`src/lib/dates.ts`:

```ts
/**
 * A month is always the ISO date of its first day: '2026-07-01'.
 * Everything is computed in local time — these are calendar months, not instants,
 * so UTC conversion would shift them across boundaries.
 */
export type MonthKey = string

const pad = (n: number) => String(n).padStart(2, '0')

export function toMonthKey(d: Date): MonthKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`
}

export function currentMonthKey(now: Date = new Date()): MonthKey {
  return toMonthKey(now)
}

function parseMonth(month: MonthKey): { year: number; monthIndex: number } {
  const [year, monthNumber] = month.split('-').map(Number)
  return { year, monthIndex: monthNumber - 1 }
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const { year, monthIndex } = parseMonth(month)
  return toMonthKey(new Date(year, monthIndex + delta, 1))
}

export function daysInMonth(month: MonthKey): number {
  const { year, monthIndex } = parseMonth(month)
  // Day 0 of the next month is the last day of this one.
  return new Date(year, monthIndex + 1, 0).getDate()
}

export function monthLabel(month: MonthKey, locale = 'en-US'): string {
  const { year, monthIndex } = parseMonth(month)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(year, monthIndex, 1),
  )
}

export function isSameMonth(month: MonthKey, d: Date): boolean {
  return toMonthKey(d) === month
}

export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
```

- [ ] **Step 8: Run the full suite**

```bash
rm src/smoke.test.ts
npm run test
```

Expected: PASS, all money and date tests green.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat: add money and date primitives"
```

---

## Task 3: Domain calculations

**Files:**
- Create: `src/domain/savings.ts`, `src/domain/burnRate.ts`, `src/domain/budgetStatus.ts`
- Test: `src/domain/savings.test.ts`, `src/domain/burnRate.test.ts`, `src/domain/budgetStatus.test.ts`

**Interfaces:**
- Consumes: `daysInMonth`, `isSameMonth`, `toMonthKey` from `@/lib/dates`; `percentOf` from `@/lib/money`
- Produces:
  - `DEFAULT_SAVE_PERCENT = 60`
  - `type Split = { remainingCents: number; saveCents: number; funCents: number }`
  - `splitRemaining(salaryCents: number, spentCents: number, savePercent: number): Split`
  - `type MonthPhase = 'past' | 'current' | 'future'`
  - `type BurnRateInput = { month: MonthKey; today: Date; salaryCents: number; spentCents: number; savePercent: number }`
  - `type BurnRate = { phase: MonthPhase; daysInMonth: number; daysElapsed: number; daysRemaining: number; dailyBurnCents: number; safePerDayCents: number; projectedTotalCents: number; funCents: number; isOverPace: boolean }`
  - `computeBurnRate(input: BurnRateInput): BurnRate`
  - `type BudgetLevel = 'none' | 'ok' | 'warning' | 'over'`
  - `budgetLevel(spentCents: number, budgetCents: number | null): BudgetLevel`
  - `budgetPercent(spentCents: number, budgetCents: number | null): number`

The save/fun split is the app's central idea, so read the spec's "The savings model" section
before implementing: both figures are live recommendations over what is *left*, not fixed
budgets, and they shrink as spending rises.

- [ ] **Step 1: Write the failing split tests**

`src/domain/savings.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { splitRemaining, DEFAULT_SAVE_PERCENT } from './savings'

describe('splitRemaining', () => {
  it('defaults to a 60/40 split', () => {
    expect(DEFAULT_SAVE_PERCENT).toBe(60)
  })

  it('splits what is left of the salary', () => {
    const result = splitRemaining(500_000, 100_000, 60)
    expect(result.remainingCents).toBe(400_000)
    expect(result.saveCents).toBe(240_000)
    expect(result.funCents).toBe(160_000)
  })

  it('always has the two buckets sum to the remainder', () => {
    // 33% of 100_001 is 33_000.33 — fun takes the leftover cent so nothing is lost.
    const result = splitRemaining(100_001, 0, 33)
    expect(result.saveCents + result.funCents).toBe(result.remainingCents)
    expect(result.saveCents).toBe(33_000)
    expect(result.funCents).toBe(67_001)
  })

  it('gives everything to saving at 100 percent', () => {
    const result = splitRemaining(500_000, 100_000, 100)
    expect(result.saveCents).toBe(400_000)
    expect(result.funCents).toBe(0)
  })

  it('gives everything to fun at 0 percent', () => {
    const result = splitRemaining(500_000, 100_000, 0)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(400_000)
  })

  it('shrinks both buckets as spending rises', () => {
    const early = splitRemaining(500_000, 100_000, 60)
    const later = splitRemaining(500_000, 300_000, 60)
    expect(later.saveCents).toBeLessThan(early.saveCents)
    expect(later.funCents).toBeLessThan(early.funCents)
  })

  it('zeroes both buckets when spending exceeds the salary', () => {
    const result = splitRemaining(500_000, 600_000, 60)
    expect(result.remainingCents).toBe(-100_000)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(0)
  })

  it('zeroes both buckets when no salary is set', () => {
    const result = splitRemaining(0, 0, 60)
    expect(result.remainingCents).toBe(0)
    expect(result.saveCents).toBe(0)
    expect(result.funCents).toBe(0)
  })

  it('clamps a percentage above 100', () => {
    expect(splitRemaining(100_000, 0, 150).saveCents).toBe(100_000)
  })

  it('clamps a negative percentage', () => {
    expect(splitRemaining(100_000, 0, -20).saveCents).toBe(0)
  })
})
```

- [ ] **Step 2: Run the savings tests to verify they fail**

Run: `npx vitest run src/domain/savings.test.ts`
Expected: FAIL — cannot resolve `./savings`.

- [ ] **Step 3: Implement savings.ts**

`src/domain/savings.ts`:

```ts
export const DEFAULT_SAVE_PERCENT = 60

export type Split = {
  remainingCents: number
  saveCents: number
  funCents: number
}

/**
 * Splits what is left of the salary into a save bucket and a fun bucket.
 *
 * Both are live recommendations over the remainder, not fixed budgets: spending
 * lowers `remaining`, so both buckets shrink with it. Once spending passes the
 * salary there is nothing to allocate and both are zero — `remainingCents` still
 * reports the true (negative) figure so the UI can show the overspend.
 *
 * Fun takes the rounding leftover so the two buckets always sum to the remainder.
 */
export function splitRemaining(
  salaryCents: number,
  spentCents: number,
  savePercent: number,
): Split {
  const remainingCents = salaryCents - spentCents
  if (remainingCents <= 0) return { remainingCents, saveCents: 0, funCents: 0 }

  const pct = Math.min(100, Math.max(0, savePercent))
  const saveCents = Math.round((remainingCents * pct) / 100)

  return { remainingCents, saveCents, funCents: remainingCents - saveCents }
}
```

- [ ] **Step 4: Run the savings tests to verify they pass**

Run: `npx vitest run src/domain/savings.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the failing burn-rate tests**

`src/domain/burnRate.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { computeBurnRate } from './burnRate'

const base = {
  month: '2026-07-01',
  salaryCents: 1_000_000,
  savePercent: 60,
}

const july10 = new Date(2026, 6, 10)

describe('computeBurnRate — current month', () => {
  const result = computeBurnRate({ ...base, today: july10, spentCents: 100_000 })

  it('reports the phase as current', () => {
    expect(result.phase).toBe('current')
  })

  it('counts elapsed and remaining days inclusive of today', () => {
    expect(result.daysInMonth).toBe(31)
    expect(result.daysElapsed).toBe(10)
    expect(result.daysRemaining).toBe(21)
  })

  it('computes daily burn from days elapsed', () => {
    expect(result.dailyBurnCents).toBe(10_000)
  })

  it('projects the month total from the daily burn', () => {
    expect(result.projectedTotalCents).toBe(310_000)
  })

  it('spreads the fun bucket over the remaining days', () => {
    // remaining 900_000 → fun is 40% = 360_000, over 21 remaining days
    expect(result.funCents).toBe(360_000)
    expect(result.safePerDayCents).toBe(17_142)
  })

  it('is not over pace when the projection stays within the salary', () => {
    expect(result.isOverPace).toBe(false)
  })

  it('is over pace when the projection exceeds the salary', () => {
    const over = computeBurnRate({ ...base, today: july10, spentCents: 400_000 })
    expect(over.projectedTotalCents).toBe(1_240_000)
    expect(over.isOverPace).toBe(true)
  })

  it('clamps safe-per-day at zero once spending passes the salary', () => {
    const blown = computeBurnRate({ ...base, today: july10, spentCents: 1_100_000 })
    expect(blown.funCents).toBe(0)
    expect(blown.safePerDayCents).toBe(0)
    expect(blown.isOverPace).toBe(true)
  })

  it('handles the last day of the month without dividing by zero', () => {
    const lastDay = computeBurnRate({
      ...base,
      today: new Date(2026, 6, 31),
      spentCents: 310_000,
    })
    expect(lastDay.daysRemaining).toBe(0)
    expect(lastDay.safePerDayCents).toBe(0)
    expect(Number.isFinite(lastDay.dailyBurnCents)).toBe(true)
  })

  it('gives a safe-per-day of zero when everything goes to saving', () => {
    const allSave = computeBurnRate({
      ...base,
      savePercent: 100,
      today: july10,
      spentCents: 100_000,
    })
    expect(allSave.funCents).toBe(0)
    expect(allSave.safePerDayCents).toBe(0)
  })
})

describe('computeBurnRate — past month', () => {
  const result = computeBurnRate({
    ...base,
    month: '2026-06-01',
    today: july10,
    spentCents: 600_000,
  })

  it('reports the phase as past', () => {
    expect(result.phase).toBe('past')
  })

  it('treats the whole month as elapsed', () => {
    expect(result.daysElapsed).toBe(30)
    expect(result.daysRemaining).toBe(0)
  })

  it('reports the actual total as the projection', () => {
    expect(result.projectedTotalCents).toBe(600_000)
  })

  it('offers no safe-per-day figure', () => {
    expect(result.safePerDayCents).toBe(0)
  })

  it('is not over pace when the month finished within the salary', () => {
    expect(result.isOverPace).toBe(false)
  })

  it('is over pace when the month finished in the red', () => {
    const blown = computeBurnRate({
      ...base,
      month: '2026-06-01',
      today: july10,
      spentCents: 1_100_000,
    })
    expect(blown.isOverPace).toBe(true)
  })
})

describe('computeBurnRate — future month', () => {
  const result = computeBurnRate({
    ...base,
    month: '2026-09-01',
    today: july10,
    spentCents: 0,
  })

  it('reports the phase as future', () => {
    expect(result.phase).toBe('future')
  })

  it('has no elapsed days', () => {
    expect(result.daysElapsed).toBe(0)
    expect(result.daysRemaining).toBe(30)
  })

  it('has no burn and no projection', () => {
    expect(result.dailyBurnCents).toBe(0)
    expect(result.projectedTotalCents).toBe(0)
    expect(result.isOverPace).toBe(false)
  })

  it('spreads the whole fun bucket across every day', () => {
    expect(result.funCents).toBe(400_000)
    expect(result.safePerDayCents).toBe(Math.floor(400_000 / 30))
  })
})

describe('computeBurnRate — no salary set', () => {
  it('reports a zero fun bucket rather than a negative figure', () => {
    const result = computeBurnRate({
      month: '2026-07-01',
      today: july10,
      salaryCents: 0,
      savePercent: 60,
      spentCents: 50_000,
    })
    expect(result.funCents).toBe(0)
    expect(result.safePerDayCents).toBe(0)
    expect(result.isOverPace).toBe(true)
  })
})
```

- [ ] **Step 6: Run the burn-rate tests to verify they fail**

Run: `npx vitest run src/domain/burnRate.test.ts`
Expected: FAIL — cannot resolve `./burnRate`.

- [ ] **Step 7: Implement burnRate.ts**

`src/domain/burnRate.ts`:

```ts
import { daysInMonth, isSameMonth, toMonthKey, type MonthKey } from '@/lib/dates'
import { splitRemaining } from './savings'

export type MonthPhase = 'past' | 'current' | 'future'

export type BurnRateInput = {
  month: MonthKey
  today: Date
  salaryCents: number
  spentCents: number
  savePercent: number
}

export type BurnRate = {
  phase: MonthPhase
  daysInMonth: number
  daysElapsed: number
  daysRemaining: number
  dailyBurnCents: number
  safePerDayCents: number
  projectedTotalCents: number
  funCents: number
  isOverPace: boolean
}

function phaseOf(month: MonthKey, today: Date): MonthPhase {
  if (isSameMonth(month, today)) return 'current'
  return month < toMonthKey(today) ? 'past' : 'future'
}

/**
 * Burn rate for a month. Days elapsed includes today, because money spent today
 * has already been spent — excluding it would understate the daily rate on the 1st.
 *
 * "Safe per day" spreads the fun bucket over the days left: spend that much a day
 * and the save bucket survives the month intact. Over-pace means the projection
 * runs past the salary itself — the month ends in the red.
 */
export function computeBurnRate(input: BurnRateInput): BurnRate {
  const { month, today, salaryCents, spentCents, savePercent } = input

  const phase = phaseOf(month, today)
  const total = daysInMonth(month)

  const daysElapsed = phase === 'past' ? total : phase === 'future' ? 0 : today.getDate()
  const daysRemaining = total - daysElapsed

  const dailyBurnCents = daysElapsed > 0 ? Math.round(spentCents / daysElapsed) : 0

  const projectedTotalCents =
    phase === 'current' ? dailyBurnCents * total : phase === 'past' ? spentCents : 0

  const { funCents } = splitRemaining(salaryCents, spentCents, savePercent)
  const safePerDayCents = daysRemaining > 0 ? Math.floor(funCents / daysRemaining) : 0

  const isOverPace = phase === 'future' ? false : projectedTotalCents > salaryCents

  return {
    phase,
    daysInMonth: total,
    daysElapsed,
    daysRemaining,
    dailyBurnCents,
    safePerDayCents,
    projectedTotalCents,
    funCents,
    isOverPace,
  }
}
```

- [ ] **Step 8: Run the burn-rate tests to verify they pass**

Run: `npx vitest run src/domain/burnRate.test.ts`
Expected: PASS.

- [ ] **Step 9: Write the failing budget-status tests**

`src/domain/budgetStatus.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { budgetLevel, budgetPercent } from './budgetStatus'

describe('budgetLevel', () => {
  it('is none when no budget is set', () => {
    expect(budgetLevel(5_000, null)).toBe('none')
  })

  it('is none when the budget is zero', () => {
    expect(budgetLevel(5_000, 0)).toBe('none')
  })

  it('is ok below 80 percent', () => {
    expect(budgetLevel(7_900, 10_000)).toBe('ok')
  })

  it('is warning at exactly 80 percent', () => {
    expect(budgetLevel(8_000, 10_000)).toBe('warning')
  })

  it('is warning just under the budget', () => {
    expect(budgetLevel(9_999, 10_000)).toBe('warning')
  })

  it('is over at exactly 100 percent', () => {
    expect(budgetLevel(10_000, 10_000)).toBe('over')
  })

  it('is over above the budget', () => {
    expect(budgetLevel(12_000, 10_000)).toBe('over')
  })

  it('is ok with nothing spent', () => {
    expect(budgetLevel(0, 10_000)).toBe('ok')
  })
})

describe('budgetPercent', () => {
  it('computes the percentage spent', () => {
    expect(budgetPercent(2_500, 10_000)).toBe(25)
  })

  it('returns 0 when no budget is set', () => {
    expect(budgetPercent(2_500, null)).toBe(0)
  })

  it('reports over-budget percentages above 100', () => {
    expect(budgetPercent(15_000, 10_000)).toBe(150)
  })
})
```

- [ ] **Step 10: Run the budget-status tests to verify they fail**

Run: `npx vitest run src/domain/budgetStatus.test.ts`
Expected: FAIL — cannot resolve `./budgetStatus`.

- [ ] **Step 11: Implement budgetStatus.ts**

`src/domain/budgetStatus.ts`:

```ts
import { percentOf } from '@/lib/money'

export type BudgetLevel = 'none' | 'ok' | 'warning' | 'over'

const WARNING_THRESHOLD = 80

export function budgetLevel(spentCents: number, budgetCents: number | null): BudgetLevel {
  if (!budgetCents || budgetCents <= 0) return 'none'

  const pct = percentOf(spentCents, budgetCents)
  if (pct >= 100) return 'over'
  if (pct >= WARNING_THRESHOLD) return 'warning'
  return 'ok'
}

export function budgetPercent(spentCents: number, budgetCents: number | null): number {
  if (!budgetCents || budgetCents <= 0) return 0
  return percentOf(spentCents, budgetCents)
}
```

- [ ] **Step 12: Run the full suite**

Run: `npm run test`
Expected: PASS — money, dates, savings, burn rate, budget status all green.

- [ ] **Step 13: Commit**

```bash
git add -A
git commit -m "feat: add savings, burn rate, and budget status calculations"
```

---

## Task 4: Database schema and Row Level Security

**Files:**
- Create: `supabase/config.toml` (generated), `supabase/migrations/0001_schema.sql`, `supabase/migrations/0002_rls.sql`, `supabase/migrations/0003_new_user.sql`
- Test: `supabase/tests/rls_test.sql`

**Interfaces:**
- Consumes: nothing
- Produces: tables `households`, `household_members`, `household_settings`, `categories`, `monthly_salaries`, `recurring_rules`, `budgets`, `expenses`; helper `public.my_household_ids()`; a signup trigger that provisions a household with default settings and eight starter categories.

- [ ] **Step 1: Initialize and start Supabase locally**

```bash
supabase init
supabase start
```

`supabase start` prints an API URL, anon key, and DB URL. Keep them — Task 6 needs the URL and anon key.

- [ ] **Step 2: Write the schema migration**

`supabase/migrations/0001_schema.sql`:

```sql
-- Households own all data. A single user gets one household at signup; adding
-- members later requires no schema change.
create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'My household',
  created_at timestamptz not null default now()
);

create table household_members (
  household_id uuid not null references households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_idx on household_members(user_id);

create table household_settings (
  household_id uuid primary key references households(id) on delete cascade,
  currency text not null default 'USD' check (char_length(currency) = 3),
  locale text not null default 'en-US',
  -- What share of each month's remainder goes to saving; fun gets the rest.
  save_percent int not null default 60 check (save_percent between 0 and 100),
  updated_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  color text not null default '#3b6ef6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- Names are unique among live categories only, so an archived "Rent" does not
-- block creating a new one.
create unique index categories_unique_live_name
  on categories(household_id, lower(name))
  where archived_at is null;

create index categories_household_idx on categories(household_id);

create table monthly_salaries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents >= 0),
  updated_at timestamptz not null default now(),
  unique (household_id, month)
);

create table recurring_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete restrict,
  label text not null check (char_length(trim(label)) between 1 and 60),
  amount_cents bigint not null check (amount_cents > 0),
  -- Capped at 28 so every rule lands in every month with no clamping logic.
  day_of_month int not null check (day_of_month between 1 and 28),
  start_month date not null check (extract(day from start_month) = 1),
  end_month date check (extract(day from end_month) = 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_month is null or end_month >= start_month)
);

create index recurring_rules_household_idx on recurring_rules(household_id);

create table budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount_cents bigint not null check (amount_cents >= 0),
  updated_at timestamptz not null default now(),
  unique (household_id, category_id, month)
);

create index budgets_lookup_idx on budgets(household_id, month);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  category_id uuid not null references categories(id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  note text check (char_length(note) <= 200),
  recurring_rule_id uuid references recurring_rules(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index expenses_month_idx on expenses(household_id, occurred_on);

-- This is what makes recurring materialization idempotent: one expense per rule
-- per month, so reloading a month can never duplicate rent.
create unique index expenses_one_per_rule_per_month
  on expenses(recurring_rule_id, (date_trunc('month', occurred_on)))
  where recurring_rule_id is not null;

-- Money saved from sources other than the monthly split: a bonus, a gift, a
-- transfer in. Negative amounts record a withdrawal. Zero is meaningless.
create table savings_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  occurred_on date not null,
  amount_cents bigint not null check (amount_cents <> 0),
  note text check (char_length(note) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index savings_entries_lookup_idx on savings_entries(household_id, occurred_on);
```

- [ ] **Step 3: Write the RLS migration**

`supabase/migrations/0002_rls.sql`:

```sql
-- Returns the households the caller belongs to. Marked stable so Postgres can
-- cache it within a statement, and security definer so the policy on
-- household_members does not recurse into itself.
create or replace function public.my_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select household_id from household_members where user_id = auth.uid();
$$;

alter table households            enable row level security;
alter table household_members     enable row level security;
alter table household_settings    enable row level security;
alter table categories            enable row level security;
alter table monthly_salaries      enable row level security;
alter table recurring_rules       enable row level security;
alter table budgets               enable row level security;
alter table expenses              enable row level security;
alter table savings_entries       enable row level security;

create policy households_member_access on households
  for all to authenticated
  using (id in (select public.my_household_ids()))
  with check (id in (select public.my_household_ids()));

create policy household_members_self_access on household_members
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Every remaining table is scoped identically on household_id.
create policy household_settings_access on household_settings
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy categories_access on categories
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy monthly_salaries_access on monthly_salaries
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy recurring_rules_access on recurring_rules
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy budgets_access on budgets
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy expenses_access on expenses
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));

create policy savings_entries_access on savings_entries
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));
```

- [ ] **Step 4: Write the signup trigger migration**

`supabase/migrations/0003_new_user.sql`:

```sql
-- Provisions a household, membership, settings, and starter categories so the
-- app is never empty on first login.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_household_id uuid;
begin
  insert into households (name) values ('My household') returning id into new_household_id;

  insert into household_members (household_id, user_id, role)
  values (new_household_id, new.id, 'owner');

  insert into household_settings (household_id) values (new_household_id);

  insert into categories (household_id, name, color) values
    (new_household_id, 'Groceries', '#12a150'),
    (new_household_id, 'Rent',      '#3b6ef6'),
    (new_household_id, 'Transport', '#7c5cff'),
    (new_household_id, 'Utilities', '#0ea5b7'),
    (new_household_id, 'Dining',    '#d98b0b'),
    (new_household_id, 'Health',    '#d4344a'),
    (new_household_id, 'Shopping',  '#db2777'),
    (new_household_id, 'Other',     '#6b7280');

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

- [ ] **Step 5: Apply the migrations**

Run: `supabase db reset`
Expected: all three migrations apply with no errors.

- [ ] **Step 6: Write the failing RLS test**

`supabase/tests/rls_test.sql`:

```sql
begin;
select plan(9);

-- Two users, provisioned by the signup trigger.
insert into auth.users (id, email, instance_id, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bob@test.dev',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select is(
  (select count(*)::int from households),
  2,
  'signup trigger creates one household per user'
);

select is(
  (select count(*)::int from categories
   where household_id = (select household_id from household_members
                         where user_id = '11111111-1111-1111-1111-111111111111')),
  8,
  'signup trigger seeds eight starter categories'
);

select is(
  (select count(*)::int from household_settings),
  2,
  'signup trigger creates settings for each household'
);

-- Act as Alice.
set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select is(
  (select count(*)::int from households),
  1,
  'Alice sees only her own household'
);

select is(
  (select count(*)::int from categories),
  8,
  'Alice sees only her own categories'
);

-- Insert an expense in Alice's household.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 5000, current_date
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is((select count(*)::int from expenses), 1, 'Alice can insert into her household');

-- Writing into Bob's household must be rejected by the WITH CHECK clause.
select throws_ok(
  $$insert into expenses (household_id, category_id, amount_cents, occurred_on)
    select hm.household_id, c.id, 5000, current_date
    from household_members hm
    join categories c on c.household_id = hm.household_id and c.name = 'Rent'
    where hm.user_id = '22222222-2222-2222-2222-222222222222'$$,
  '42501',
  null,
  'Alice cannot insert into another household'
);

-- Act as Bob.
set local request.jwt.claims to '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is((select count(*)::int from expenses), 0, 'Bob cannot read Alice''s expenses');

select is(
  (select count(*)::int from household_settings),
  1,
  'Bob sees only his own settings'
);

select * from finish();
rollback;
```

- [ ] **Step 7: Run the RLS test**

Run: `npm run test:db`
Expected: all 9 assertions pass.

If `throws_ok` reports no exception, the `with check` clause is missing from the `expenses` policy — an RLS violation raises SQLSTATE `42501`.

- [ ] **Step 8: Commit**

```bash
git add supabase
git commit -m "feat: add database schema, RLS policies, and signup provisioning"
```

---

## Task 5: Recurring materialization and dashboard RPCs

**Files:**
- Create: `supabase/migrations/0004_rpc.sql`
- Test: `supabase/tests/recurring_test.sql`, `supabase/tests/dashboard_test.sql`, `supabase/tests/savings_test.sql`, `src/domain/savings.parity.test.ts`

**Interfaces:**
- Consumes: all tables from Task 4
- Produces:
  - `ensure_recurring_materialized(p_month date) returns int` — number of expenses inserted
  - `month_dashboard(p_month date) returns jsonb` with keys `month`, `currency`, `locale`, `salary_cents`, `spent_cents`, `fixed_cents`, `variable_cents`, `save_percent`, `remaining_cents`, `save_cents`, `fun_cents`, `categories[]` where each entry is `{category_id, name, color, spent_cents, budget_cents}`
  - `savings_balance(p_month date) returns jsonb` with keys `month`, `accrued_cents`, `manual_cents`, `total_cents`, `current_month_cents`

- [ ] **Step 1: Write the RPC migration**

`supabase/migrations/0004_rpc.sql`:

```sql
-- Inserts one expense per active recurring rule covering p_month.
-- Idempotent through expenses_one_per_rule_per_month: calling it repeatedly for
-- the same month inserts nothing the second time.
create or replace function public.ensure_recurring_materialized(p_month date)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  month_start date := date_trunc('month', p_month)::date;
  inserted_count int;
begin
  with candidates as (
    select
      r.household_id,
      r.category_id,
      r.amount_cents,
      r.label,
      r.id as rule_id,
      (month_start + (r.day_of_month - 1) * interval '1 day')::date as occurred_on
    from recurring_rules r
    where r.is_active
      and r.household_id in (select public.my_household_ids())
      and r.start_month <= month_start
      and (r.end_month is null or r.end_month >= month_start)
  )
  insert into expenses (household_id, category_id, amount_cents, occurred_on, note, recurring_rule_id, created_by)
  select household_id, category_id, amount_cents, occurred_on, label, rule_id, auth.uid()
  from candidates
  on conflict do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- The entire dashboard in one round trip.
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
      (select amount_cents from monthly_salaries
       where household_id = hid and month = month_start),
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
    -- Categories with no spend and no budget are noise on the dashboard.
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
    -- The split, mirroring src/domain/savings.ts: fun takes the rounding leftover
    -- so the two buckets always sum to the remainder. Both are zero once spending
    -- passes the salary, but remaining_cents still reports the true overspend.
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

-- The running savings balance as of p_month: every month's save bucket accrued,
-- plus manual entries. Always computed, never stored, so correcting an old expense
-- flows through to today's balance with no reconciliation step.
--
-- Note: save_percent is the current setting applied to every month. Changing it
-- re-scores history. That is the deliberate simplification — the alternative is
-- snapshotting the percentage per month, which nobody asked for.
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
begin
  select household_id into hid from household_members where user_id = auth.uid() limit 1;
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
            where e.household_id = hid
              and e.occurred_on >= ms.month
              and e.occurred_on < (ms.month + interval '1 month')::date
          ), 0) as remaining_cents
    from monthly_salaries ms
    where ms.household_id = hid
      and ms.month <= month_start
  )
  select
    coalesce(sum(case when remaining_cents > 0
                      then round(remaining_cents * pct / 100.0) else 0 end), 0),
    coalesce(sum(case when month = month_start and remaining_cents > 0
                      then round(remaining_cents * pct / 100.0) else 0 end), 0)
  into accrued, this_month
  from per_month;

  select coalesce(sum(amount_cents), 0) into manual
  from savings_entries
  where household_id = hid and occurred_on < month_end;

  return jsonb_build_object(
    'month', month_start,
    'accrued_cents', accrued,
    'manual_cents', manual,
    'total_cents', accrued + manual,
    'current_month_cents', this_month
  );
end;
$$;
```

The split formula is duplicated between SQL and `src/domain/savings.ts` on purpose: SQL owns the
dashboard and balance payloads, TypeScript owns the instant settings preview. Postgres `round()`
and JavaScript `Math.round()` agree on positive values (both round half away from zero there), and
the split only runs on a positive remainder. Step 7 below asserts the two agree on shared inputs.

- [ ] **Step 2: Apply the migration**

Run: `supabase db reset`
Expected: four migrations apply cleanly.

- [ ] **Step 3: Write the failing recurring test**

`supabase/tests/recurring_test.sql`:

```sql
begin;
select plan(6);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 800000, 1, '2026-06-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (select public.ensure_recurring_materialized('2026-07-01')),
  1,
  'materializes one expense for an active rule'
);

select is(
  (select public.ensure_recurring_materialized('2026-07-01')),
  0,
  'is idempotent — a second call inserts nothing'
);

select is(
  (select count(*)::int from expenses where occurred_on >= '2026-07-01' and occurred_on < '2026-08-01'),
  1,
  'still exactly one rent expense after two calls'
);

select is(
  (select public.ensure_recurring_materialized('2026-08-01')),
  1,
  'materializes again in the following month'
);

-- A rule that ended before the month must not materialize.
update recurring_rules set end_month = '2026-08-01';
select is(
  (select public.ensure_recurring_materialized('2026-09-01')),
  0,
  'does not materialize past a rule end month'
);

-- An inactive rule must not materialize.
update recurring_rules set end_month = null, is_active = false;
select is(
  (select public.ensure_recurring_materialized('2026-10-01')),
  0,
  'does not materialize an inactive rule'
);

select * from finish();
rollback;
```

- [ ] **Step 4: Run the recurring test**

Run: `npm run test:db`
Expected: RLS test still passes; all 6 recurring assertions pass.

- [ ] **Step 5: Write the failing dashboard test**

`supabase/tests/dashboard_test.sql`:

```sql
begin;
select plan(10);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- 5000.00 salary, default 60/40 save/fun split.
insert into monthly_salaries (household_id, month, amount_cents)
select household_id, '2026-07-01', 500000 from household_members
where user_id = '11111111-1111-1111-1111-111111111111';

-- One recurring rent expense (fixed) and two variable groceries expenses.
insert into recurring_rules (household_id, category_id, label, amount_cents, day_of_month, start_month)
select hm.household_id, c.id, 'Rent', 150000, 1, '2026-07-01'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Rent'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select public.ensure_recurring_materialized('2026-07-01');

insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, v.cents, '2026-07-10'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
cross join (values (30000), (20000)) as v(cents)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

-- A budget on Groceries.
insert into budgets (household_id, category_id, month, amount_cents)
select hm.household_id, c.id, '2026-07-01', 60000
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.month_dashboard('2026-07-01') ->> 'salary_cents')::bigint,
  500000::bigint,
  'reports the month salary'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'spent_cents')::bigint,
  200000::bigint,
  'sums all expenses in the month'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fixed_cents')::bigint,
  150000::bigint,
  'counts recurring expenses as fixed'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'variable_cents')::bigint,
  50000::bigint,
  'counts non-recurring expenses as variable'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'remaining_cents')::bigint,
  300000::bigint,
  'reports what is left of the salary'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'save_cents')::bigint,
  180000::bigint,
  'sends 60 percent of the remainder to saving'
);

select is(
  (public.month_dashboard('2026-07-01') ->> 'fun_cents')::bigint,
  120000::bigint,
  'leaves the rest as fun money'
);

select is(
  jsonb_array_length(public.month_dashboard('2026-07-01') -> 'categories'),
  2,
  'includes only categories with spend or a budget'
);

select is(
  (select (c ->> 'budget_cents')::bigint
   from jsonb_array_elements(public.month_dashboard('2026-07-01') -> 'categories') c
   where c ->> 'name' = 'Groceries'),
  60000::bigint,
  'attaches the budget to its category'
);

select is(
  (public.month_dashboard('2026-08-01') ->> 'spent_cents')::bigint,
  0::bigint,
  'reports an empty month as zero rather than null'
);

select * from finish();
rollback;
```

- [ ] **Step 6: Write the failing savings balance test**

`supabase/tests/savings_test.sql`:

```sql
begin;
select plan(8);

insert into auth.users (id, email, instance_id, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'alice@test.dev',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

-- Two months of salary at 5000.00, default 60% save.
insert into monthly_salaries (household_id, month, amount_cents)
select hm.household_id, m.month, 500000
from household_members hm
cross join (values ('2026-06-01'::date), ('2026-07-01'::date)) as m(month)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-06-01') ->> 'accrued_cents')::bigint,
  300000::bigint,
  'accrues 60 percent of an unspent month'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  600000::bigint,
  'accumulates across months'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'accrued_cents')::bigint,
  300000::bigint,
  'a past month does not include later months'
);

-- Spend 1000.00 in June: remaining 4000.00, save 2400.00.
insert into expenses (household_id, category_id, amount_cents, occurred_on)
select hm.household_id, c.id, 100000, '2026-06-15'
from household_members hm
join categories c on c.household_id = hm.household_id and c.name = 'Groceries'
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'accrued_cents')::bigint,
  540000::bigint,
  'spending reduces the month it belongs to'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'current_month_cents')::bigint,
  300000::bigint,
  'reports this month''s contribution separately'
);

-- A manual entry and a withdrawal.
insert into savings_entries (household_id, occurred_on, amount_cents, note)
select hm.household_id, v.day, v.cents, v.note
from household_members hm
cross join (values ('2026-06-20'::date, 50000::bigint, 'Bonus'),
                   ('2026-07-05'::date, -20000::bigint, 'Withdrawal')) as v(day, cents, note)
where hm.user_id = '11111111-1111-1111-1111-111111111111';

select is(
  (public.savings_balance('2026-07-01') ->> 'manual_cents')::bigint,
  30000::bigint,
  'nets manual deposits against withdrawals'
);

select is(
  (public.savings_balance('2026-06-01') ->> 'manual_cents')::bigint,
  50000::bigint,
  'excludes manual entries dated after the month'
);

select is(
  (public.savings_balance('2026-07-01') ->> 'total_cents')::bigint,
  570000::bigint,
  'totals accrued plus manual'
);

select * from finish();
rollback;
```

- [ ] **Step 7: Assert SQL and TypeScript agree on the split**

The formula lives in both languages by design. This test pins them together.

`src/domain/savings.parity.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { splitRemaining } from './savings'

/**
 * Mirrors the SQL in supabase/migrations/0004_rpc.sql:
 *   save = round(remaining * pct / 100.0), fun = remaining - save
 * Postgres round() and Math.round() both round half away from zero on positive
 * values, and the split only runs on a positive remainder — so these agree.
 */
function sqlSplit(remaining: number, pct: number) {
  if (remaining <= 0) return { save: 0, fun: 0 }
  const save = Math.round((remaining * pct) / 100)
  return { save, fun: remaining - save }
}

describe('SQL and TypeScript split parity', () => {
  const cases: Array<[number, number]> = [
    [400_000, 60], [300_000, 60], [100_001, 33], [1, 60], [1, 50],
    [99_999, 1], [99_999, 99], [7, 50], [3, 50], [500_000, 0], [500_000, 100],
  ]

  it.each(cases)('agrees for remaining=%i pct=%i', (remaining, pct) => {
    const ts = splitRemaining(remaining, 0, pct)
    const sql = sqlSplit(remaining, pct)
    expect(ts.saveCents).toBe(sql.save)
    expect(ts.funCents).toBe(sql.fun)
  })

  it.each(cases)('buckets sum to the remainder for %i at %i percent', (remaining) => {
    const ts = splitRemaining(remaining, 0, 60)
    expect(ts.saveCents + ts.funCents).toBe(remaining)
  })
})
```

- [ ] **Step 8: Run both suites**

```bash
npm run test:db
npm run test
```

Expected: four SQL files pass (9 + 6 + 10 + 8 assertions) and the parity test passes.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "feat: add recurring materialization, dashboard, and savings balance RPCs"
```

---

## Task 6: Supabase client, types, and authentication

**Files:**
- Create: `src/lib/supabase.ts`, `src/lib/types.ts`, `src/lib/queryClient.ts`, `src/features/auth/AuthProvider.tsx`, `src/features/auth/LoginPage.tsx`, `src/features/auth/RequireAuth.tsx`, `src/components/Button.tsx`, `src/components/Input.tsx`
- Modify: `src/main.tsx`, `src/App.tsx`
- Test: `src/features/auth/LoginPage.test.tsx`

**Interfaces:**
- Consumes: the database from Tasks 4–5
- Produces:
  - `supabase` — the client singleton from `@/lib/supabase`
  - `useAuth(): { session: Session | null; user: User | null; loading: boolean; signOut: () => Promise<void> }`
  - `<RequireAuth>` — renders children only when a session exists, otherwise redirects to `/login`
  - `queryClient` from `@/lib/queryClient`
  - `<Button variant="primary" | "secondary" | "danger">`, `<Input label error>`
  - Row types: `Category`, `HouseholdSettings`, `MonthlySalary`, `RecurringRule`, `Budget`, `Expense`, `DashboardPayload`, `DashboardCategory`

- [ ] **Step 1: Write the shared types**

`src/lib/types.ts`:

```ts
export type Category = {
  id: string
  household_id: string
  name: string
  color: string
  icon: string | null
  archived_at: string | null
}

export type HouseholdSettings = {
  household_id: string
  currency: string
  locale: string
  save_percent: number
}

export type MonthlySalary = {
  id: string
  household_id: string
  month: string
  amount_cents: number
}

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
  save_percent: number
  remaining_cents: number
  save_cents: number
  fun_cents: number
  categories: DashboardCategory[]
}

export type SavingsEntry = {
  id: string
  household_id: string
  occurred_on: string
  amount_cents: number
  note: string | null
  created_at: string
}

export type SavingsBalance = {
  month: string
  accrued_cents: number
  manual_cents: number
  total_cents: number
  current_month_cents: number
}
```

- [ ] **Step 2: Write the Supabase client and query client**

`src/lib/supabase.ts`:

```ts
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.')
}

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
})
```

`src/lib/queryClient.ts`:

```ts
import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})
```

- [ ] **Step 3: Write the UI primitives**

`src/components/Button.tsx`:

```tsx
import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger'
}

const styles = {
  primary: 'bg-accent text-white hover:bg-blue-700',
  secondary: 'bg-white text-ink border border-slate-300 hover:bg-slate-50',
  danger: 'bg-bad text-white hover:bg-red-700',
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  return (
    <button
      {...props}
      className={`rounded-lg px-4 py-2.5 text-sm font-medium transition
                  disabled:opacity-50 disabled:cursor-not-allowed
                  ${styles[variant]} ${className}`}
    />
  )
}
```

`src/components/Input.tsx`:

```tsx
import { forwardRef, type InputHTMLAttributes } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, Props>(function Input(
  { label, error, id, ...props },
  ref,
) {
  const inputId = id ?? `input-${label.toLowerCase().replace(/\s+/g, '-')}`

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        {...props}
        id={inputId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-errormessage={error ? `${inputId}-error` : undefined}
        className="rounded-lg border border-slate-300 px-3 py-2.5 text-base
                   focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      />
      {error && (
        <p id={`${inputId}-error`} role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
    </div>
  )
})
```

- [ ] **Step 4: Write the auth provider**

`src/features/auth/AuthProvider.tsx`:

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AuthValue = {
  session: Session | null
  user: User | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })

    return () => sub.subscription.unsubscribe()
  }, [])

  const value: AuthValue = {
    session,
    user: session?.user ?? null,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
```

- [ ] **Step 5: Write the failing login page test**

`src/features/auth/LoginPage.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { LoginPage } from './LoginPage'

const signInWithPassword = vi.fn()
const signUp = vi.fn()

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: unknown[]) => signInWithPassword(...args),
      signUp: (...args: unknown[]) => signUp(...args),
    },
  },
}))

function renderLogin() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  signInWithPassword.mockResolvedValue({ error: null })
  signUp.mockResolvedValue({ error: null })
})

describe('LoginPage', () => {
  it('signs in with the entered credentials', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'hunter2hunter2')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'alice@test.dev',
      password: 'hunter2hunter2',
    })
  })

  it('shows the error returned by Supabase', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'wrongpassword')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials')
  })

  it('switches to sign-up mode and creates an account', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByRole('button', { name: /create one/i }))
    await user.type(screen.getByLabelText('Email'), 'bob@test.dev')
    await user.type(screen.getByLabelText('Password'), 'hunter2hunter2')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(signUp).toHaveBeenCalledWith({
      email: 'bob@test.dev',
      password: 'hunter2hunter2',
    })
    expect(signInWithPassword).not.toHaveBeenCalled()
  })

  it('rejects a password shorter than eight characters', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText('Email'), 'alice@test.dev')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 6: Run the login test to verify it fails**

Run: `npx vitest run src/features/auth/LoginPage.test.tsx`
Expected: FAIL — cannot resolve `./LoginPage`.

- [ ] **Step 7: Implement the login page**

`src/features/auth/LoginPage.tsx`:

```tsx
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters'),
})

type FormValues = z.infer<typeof schema>

export function LoginPage() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [serverError, setServerError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  const onSubmit = async ({ email, password }: FormValues) => {
    setServerError(null)
    setNotice(null)

    const { error } =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })

    if (error) {
      setServerError(error.message)
      return
    }

    if (mode === 'signup') {
      setNotice('Account created. Check your email if confirmation is required.')
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-6">
      <header>
        <h1 className="text-2xl font-semibold">ExpensesManager</h1>
        <p className="mt-1 text-sm text-muted">
          {mode === 'signin' ? 'Sign in to your account.' : 'Create an account to get started.'}
        </p>
      </header>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Input
          label="Password"
          type="password"
          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
          error={errors.password?.message}
          {...register('password')}
        />

        {serverError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
            {serverError}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-good">
            {notice}
          </p>
        )}

        <Button type="submit" disabled={isSubmitting}>
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
      </form>

      <p className="text-center text-sm text-muted">
        {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
        <button
          type="button"
          className="font-medium text-accent underline"
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin')
            setServerError(null)
            setNotice(null)
          }}
        >
          {mode === 'signin' ? 'Create one' : 'Sign in'}
        </button>
      </p>
    </main>
  )
}
```

- [ ] **Step 8: Run the login test to verify it passes**

Run: `npx vitest run src/features/auth/LoginPage.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 9: Write the route guard**

`src/features/auth/RequireAuth.tsx`:

```tsx
import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthProvider'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted" role="status">
        Loading…
      </div>
    )
  }

  if (!session) return <Navigate to="/login" replace />

  return <>{children}</>
}
```

- [ ] **Step 10: Wire up the app entry point**

`src/main.tsx`:

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from '@/features/auth/AuthProvider'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
```

`src/App.tsx` (temporary route table — Task 7 replaces the placeholder):

```tsx
import { Routes, Route, Navigate } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { useAuth } from '@/features/auth/AuthProvider'

function Placeholder() {
  const { user, signOut } = useAuth()
  return (
    <div className="p-8">
      <p>Signed in as {user?.email}</p>
      <button onClick={signOut} className="mt-4 underline">
        Sign out
      </button>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Placeholder />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
```

Delete `src/App.css` and remove its import if the Vite template left one.

- [ ] **Step 11: Verify end to end against the local database**

```bash
cp .env.example .env
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the values `supabase start` printed. Then:

Run: `npm run dev`
Expected: `/` redirects to `/login`; creating an account signs you in and shows "Signed in as …"; reloading keeps the session; "Sign out" returns to `/login`.

Confirm the trigger fired:

```bash
supabase db reset  # only if you want a clean slate first
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" \
  -c "select name from categories order by name;"
```

Expected: the eight starter categories.

- [ ] **Step 12: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add Supabase client, shared types, and email/password auth"
```

---

## Task 7: App shell, navigation, and the month parameter

**Files:**
- Create: `src/components/AppShell.tsx`, `src/components/MonthSwitcher.tsx`, `src/components/EmptyState.tsx`, `src/components/Money.tsx`, `src/hooks/useMonthParam.ts`, `src/hooks/useOnlineStatus.ts`
- Modify: `src/App.tsx`
- Test: `src/hooks/useMonthParam.test.tsx`, `src/components/MonthSwitcher.test.tsx`

**Interfaces:**
- Consumes: `addMonths`, `currentMonthKey`, `monthLabel` from `@/lib/dates`; `formatMoney` from `@/lib/money`
- Produces:
  - `useMonthParam(): { month: MonthKey; setMonth: (m: MonthKey) => void }` — reads and writes the `?month=` search param, defaulting to the current month
  - `useOnlineStatus(): boolean`
  - `<AppShell>` — nav chrome plus offline banner, wraps every authenticated route
  - `<MonthSwitcher />` — previous / label / next
  - `<Money cents currency locale />` — renders formatted money in a `<span>`
  - `<EmptyState title description action? />`

- [ ] **Step 1: Write the failing month-param test**

`src/hooks/useMonthParam.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useMonthParam } from './useMonthParam'
import { currentMonthKey } from '@/lib/dates'

const wrapper = (initial: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initial]}>{children}</MemoryRouter>
  }

describe('useMonthParam', () => {
  it('defaults to the current month when the param is absent', () => {
    const { result } = renderHook(() => useMonthParam(), { wrapper: wrapper('/') })
    expect(result.current.month).toBe(currentMonthKey())
  })

  it('reads a valid month from the search param', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-01'),
    })
    expect(result.current.month).toBe('2026-03-01')
  })

  it('falls back to the current month when the param is malformed', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=not-a-date'),
    })
    expect(result.current.month).toBe(currentMonthKey())
  })

  it('normalizes a mid-month date to the first of the month', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-17'),
    })
    expect(result.current.month).toBe('2026-03-01')
  })

  it('updates the month', () => {
    const { result } = renderHook(() => useMonthParam(), {
      wrapper: wrapper('/?month=2026-03-01'),
    })
    act(() => result.current.setMonth('2026-04-01'))
    expect(result.current.month).toBe('2026-04-01')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/hooks/useMonthParam.test.tsx`
Expected: FAIL — cannot resolve `./useMonthParam`.

- [ ] **Step 3: Implement useMonthParam**

`src/hooks/useMonthParam.ts`:

```ts
import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { currentMonthKey, type MonthKey } from '@/lib/dates'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The selected month lives in the URL so it survives reloads and is shareable
 * between pages without a context provider.
 */
export function useMonthParam() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('month')

  let month: MonthKey = currentMonthKey()
  if (raw && ISO_DATE.test(raw) && !Number.isNaN(Date.parse(raw))) {
    month = `${raw.slice(0, 7)}-01`
  }

  const setMonth = useCallback(
    (next: MonthKey) => {
      const updated = new URLSearchParams(params)
      updated.set('month', next)
      setParams(updated, { replace: true })
    },
    [params, setParams],
  )

  return { month, setMonth }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/hooks/useMonthParam.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 5: Write the failing month switcher test**

`src/components/MonthSwitcher.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { MonthSwitcher } from './MonthSwitcher'

function renderAt(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <MonthSwitcher />
    </MemoryRouter>,
  )
}

describe('MonthSwitcher', () => {
  it('shows the current month label', () => {
    renderAt('/?month=2026-07-01')
    expect(screen.getByText('July 2026')).toBeInTheDocument()
  })

  it('moves to the previous month', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByText('June 2026')).toBeInTheDocument()
  })

  it('moves to the next month', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-07-01')
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('August 2026')).toBeInTheDocument()
  })

  it('crosses the year boundary', async () => {
    const user = userEvent.setup()
    renderAt('/?month=2026-12-01')
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByText('January 2027')).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `npx vitest run src/components/MonthSwitcher.test.tsx`
Expected: FAIL — cannot resolve `./MonthSwitcher`.

- [ ] **Step 7: Implement the presentational components**

`src/components/MonthSwitcher.tsx`:

```tsx
import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'

export function MonthSwitcher() {
  const { month, setMonth } = useMonthParam()

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Previous month"
        onClick={() => setMonth(addMonths(month, -1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ‹
      </button>
      <span className="min-w-[9rem] text-center text-sm font-medium">{monthLabel(month)}</span>
      <button
        type="button"
        aria-label="Next month"
        onClick={() => setMonth(addMonths(month, 1))}
        className="rounded-lg px-3 py-1.5 text-lg leading-none text-muted hover:bg-slate-100"
      >
        ›
      </button>
    </div>
  )
}
```

`src/components/Money.tsx`:

```tsx
import { formatMoney } from '@/lib/money'

type Props = {
  cents: number
  currency: string
  locale?: string
  className?: string
}

export function Money({ cents, currency, locale, className }: Props) {
  return <span className={className}>{formatMoney(cents, currency, locale)}</span>
}
```

`src/components/EmptyState.tsx`:

```tsx
import type { ReactNode } from 'react'

type Props = {
  title: string
  description: string
  action?: ReactNode
}

export function EmptyState({ title, description, action }: Props) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <p className="font-medium text-ink">{title}</p>
      <p className="max-w-xs text-sm text-muted">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `npx vitest run src/components/MonthSwitcher.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 9: Implement the online-status hook**

`src/hooks/useOnlineStatus.ts`:

```ts
import { useEffect, useState } from 'react'

export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)

    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  return online
}
```

- [ ] **Step 10: Implement the app shell**

`src/components/AppShell.tsx`:

```tsx
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { MonthSwitcher } from './MonthSwitcher'

const NAV = [
  { to: '/', label: 'Dashboard' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]

// The month switcher is only meaningful on month-scoped pages.
const MONTH_SCOPED = ['/', '/expenses', '/budgets']

export function AppShell({ children }: { children: ReactNode }) {
  const online = useOnlineStatus()
  const { pathname } = useLocation()

  return (
    <div className="min-h-screen pb-20 md:flex md:pb-0">
      <nav className="hidden w-52 shrink-0 border-r border-slate-200 bg-white p-4 md:block">
        <p className="mb-6 px-3 text-sm font-semibold">ExpensesManager</p>
        <ul className="flex flex-col gap-1">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm ${
                    isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-slate-50'
                  }`
                }
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="flex-1">
        {!online && (
          <p role="status" className="bg-warn/15 px-4 py-2 text-center text-sm text-warn">
            You are offline. Showing the last loaded data — changes are disabled.
          </p>
        )}

        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
          <span className="text-sm font-semibold md:hidden">ExpensesManager</span>
          {MONTH_SCOPED.includes(pathname) ? <MonthSwitcher /> : <span />}
        </header>

        <main className="mx-auto max-w-3xl p-4">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-white md:hidden">
        {NAV.slice(0, 5).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex-1 py-2.5 text-center text-[11px] ${isActive ? 'font-medium text-accent' : 'text-muted'}`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
```

- [ ] **Step 11: Replace the route table**

`src/App.tsx`:

```tsx
import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { AppShell } from '@/components/AppShell'

// Replaced task by task as each page lands.
function Stub({ name }: { name: string }) {
  return <h1 className="text-lg font-semibold">{name}</h1>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell>
              <Outlet />
            </AppShell>
          </RequireAuth>
        }
      >
        <Route path="/" element={<Stub name="Dashboard" />} />
        <Route path="/expenses" element={<Stub name="Expenses" />} />
        <Route path="/budgets" element={<Stub name="Budgets" />} />
        <Route path="/recurring" element={<Stub name="Recurring" />} />
        <Route path="/categories" element={<Stub name="Categories" />} />
        <Route path="/settings" element={<Stub name="Settings" />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
```

- [ ] **Step 12: Verify in the browser**

Run: `npm run dev`
Expected: after signing in, the sidebar (desktop) and bottom tabs (narrow window) navigate between all six stub pages; the month switcher appears only on Dashboard, Expenses, and Budgets, and updates `?month=` in the URL.

- [ ] **Step 13: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add app shell, navigation, and URL-backed month selection"
```

---

## Task 8: Categories

**Files:**
- Create: `src/features/categories/useCategories.ts`, `src/features/categories/CategoryForm.tsx`, `src/features/categories/CategoriesPage.tsx`, `src/components/Sheet.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/categories/CategoryForm.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `Category` from `@/lib/types`, `Button`, `Input`, `EmptyState`
- Produces:
  - `useCategories(): UseQueryResult<Category[]>` — live categories, name-ordered; query key `['categories']`
  - `useCreateCategory()`, `useUpdateCategory()`, `useArchiveCategory()` — mutations that invalidate `['categories']` and `['dashboard']`
  - `<CategoryForm category? onDone />`
  - `<Sheet open title onClose>` — bottom sheet on mobile, centered dialog on desktop

- [ ] **Step 1: Write the queries and mutations**

`src/features/categories/useCategories.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Category } from '@/lib/types'

export const categoriesKey = ['categories'] as const

export function useCategories() {
  return useQuery({
    queryKey: categoriesKey,
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .is('archived_at', null)
        .order('name')
      if (error) throw error
      return data ?? []
    },
  })
}

function useInvalidate() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: categoriesKey })
    client.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export function useCreateCategory() {
  const client = useQueryClient()
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { name: string; color: string }) => {
      const { error } = await supabase
        .from('categories')
        .insert({ ...input, household_id: await getHouseholdId(client) })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (input: { id: string; name: string; color: string }) => {
      const { id, ...changes } = input
      const { error } = await supabase.from('categories').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useArchiveCategory() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('categories')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

The `householdId()` lookup works because RLS restricts `household_members` to the caller's own rows, so `limit(1).single()` returns exactly their household.

- [ ] **Step 2: Write the sheet component**

`src/components/Sheet.tsx`:

```tsx
import { useEffect, type ReactNode } from 'react'

type Props = {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}

export function Sheet({ open, title, onClose, children }: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Write the failing category form test**

`src/features/categories/CategoryForm.test.tsx`:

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

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#3b6ef6' })
    expect(onDone).toHaveBeenCalled()
  })

  it('trims whitespace from the name', async () => {
    const user = userEvent.setup()
    renderForm({ onDone: vi.fn() })

    await user.type(screen.getByLabelText('Name'), '  Coffee  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({ name: 'Coffee', color: '#3b6ef6' })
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
      },
      onDone: vi.fn(),
    })

    const name = screen.getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Cafe')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({ id: 'cat-1', name: 'Cafe', color: '#12a150' })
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
})
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npx vitest run src/features/categories/CategoryForm.test.tsx`
Expected: FAIL — cannot resolve `./CategoryForm`.

- [ ] **Step 5: Implement the category form**

`src/features/categories/CategoryForm.tsx`:

```tsx
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import type { Category } from '@/lib/types'
import { useCreateCategory, useUpdateCategory } from './useCategories'

const PALETTE = ['#3b6ef6', '#12a150', '#7c5cff', '#0ea5b7', '#d98b0b', '#d4344a', '#db2777', '#6b7280']

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(40, 'Keep it under 40 characters'),
})

type FormValues = z.infer<typeof schema>

export function CategoryForm({ category, onDone }: { category?: Category; onDone: () => void }) {
  const [color, setColor] = useState(category?.color ?? PALETTE[0])
  const [serverError, setServerError] = useState<string | null>(null)

  const create = useCreateCategory()
  const update = useUpdateCategory()

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: category?.name ?? '' },
  })

  const onSubmit = async ({ name }: FormValues) => {
    setServerError(null)
    try {
      if (category) {
        await update.mutateAsync({ id: category.id, name: name.trim(), color })
      } else {
        await create.mutateAsync({ name: name.trim(), color })
      }
      onDone()
    } catch (err) {
      const code = (err as { code?: string }).code
      setServerError(
        code === '23505'
          ? 'A category with that name already exists'
          : (err as Error).message || 'Could not save the category',
      )
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <Input label="Name" autoFocus error={errors.name?.message} {...register('name')} />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((option) => (
            <button
              key={option}
              type="button"
              aria-label={`Color ${option}`}
              aria-pressed={color === option}
              onClick={() => setColor(option)}
              style={{ backgroundColor: option }}
              className={`h-8 w-8 rounded-full ${color === option ? 'ring-2 ring-ink ring-offset-2' : ''}`}
            />
          ))}
        </div>
      </fieldset>

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Save
        </Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run src/features/categories/CategoryForm.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 7: Implement the categories page**

`src/features/categories/CategoriesPage.tsx`:

```tsx
import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import type { Category } from '@/lib/types'
import { useCategories, useArchiveCategory } from './useCategories'
import { CategoryForm } from './CategoryForm'

export function CategoriesPage() {
  const { data: categories, isLoading, error } = useCategories()
  const archive = useArchiveCategory()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)

  if (isLoading) return <p className="text-muted">Loading…</p>
  if (error) return <p role="alert" className="text-bad">Could not load categories.</p>

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Categories</h1>
        <Button onClick={() => setEditing('new')}>Add category</Button>
      </div>

      {categories?.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Categories group your expenses so the dashboard can break them down."
        />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {categories?.map((category) => (
            <li key={category.id} className="flex items-center gap-3 px-4 py-3">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: category.color }}
                aria-hidden="true"
              />
              <span className="flex-1 text-sm">{category.name}</span>
              <button
                type="button"
                onClick={() => setEditing(category)}
                className="text-sm text-accent"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => archive.mutate(category.id)}
                className="text-sm text-muted hover:text-bad"
              >
                Archive
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted">
        Archiving hides a category from new entries but keeps it on past expenses.
      </p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New category' : 'Edit category'}
        onClose={() => setEditing(null)}
      >
        <CategoryForm
          category={editing && editing !== 'new' ? editing : undefined}
          onDone={() => setEditing(null)}
        />
      </Sheet>
    </section>
  )
}
```

- [ ] **Step 8: Wire the route**

In `src/App.tsx`, replace `<Route path="/categories" element={<Stub name="Categories" />} />` with:

```tsx
<Route path="/categories" element={<CategoriesPage />} />
```

and add `import { CategoriesPage } from '@/features/categories/CategoriesPage'`.

- [ ] **Step 9: Verify in the browser**

Run: `npm run dev`
Expected: `/categories` lists the eight seeded categories; adding "Coffee" makes it appear; editing renames and recolors it; archiving removes it from the list; adding a second "Coffee" shows "A category with that name already exists".

- [ ] **Step 10: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add category management"
```

---

## Task 9: Settings and monthly salary

**Files:**
- Create: `src/features/settings/useSettings.ts`, `src/features/settings/useSalary.ts`, `src/features/settings/SettingsPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/settings/SettingsPage.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `HouseholdSettings`, `parseAmount`, `formatMoney`, `splitRemaining`, `useMonthParam`
- Produces:
  - `useSettings(): UseQueryResult<HouseholdSettings>` — query key `['settings']`
  - `useUpdateSettings()` — mutation taking `{ currency, locale, save_percent }`
  - `useSalary(month): UseQueryResult<number>` — cents for the month, 0 when unset; query key `['salary', month]`
  - `useSetSalary()` — mutation taking `{ month, amountCents }`, upserts on `(household_id, month)`

- [ ] **Step 1: Write the settings queries**

`src/features/settings/useSettings.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { HouseholdSettings } from '@/lib/types'

export const settingsKey = ['settings'] as const

export function useSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: async (): Promise<HouseholdSettings> => {
      const { data, error } = await supabase.from('household_settings').select('*').single()
      if (error) throw error
      return data
    },
  })
}

export function useUpdateSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      currency: string
      locale: string
      save_percent: number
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

`src/features/settings/useSalary.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { MonthKey } from '@/lib/dates'

export const salaryKey = (month: MonthKey) => ['salary', month] as const

export function useSalary(month: MonthKey) {
  return useQuery({
    queryKey: salaryKey(month),
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from('monthly_salaries')
        .select('amount_cents')
        .eq('month', month)
        .maybeSingle()
      if (error) throw error
      return data?.amount_cents ?? 0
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
    },
  })
}
```

- [ ] **Step 2: Write the failing settings page test**

`src/features/settings/SettingsPage.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SettingsPage } from './SettingsPage'

const updateSettings = vi.fn()
const setSalary = vi.fn()

vi.mock('./useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h-1', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
    error: null,
  }),
  useUpdateSettings: () => ({ mutateAsync: updateSettings, isPending: false }),
}))

vi.mock('./useSalary', () => ({
  useSalary: () => ({ data: 500000, isLoading: false, error: null }),
  useSetSalary: () => ({ mutateAsync: setSalary, isPending: false }),
}))

vi.mock('@/features/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { email: 'alice@test.dev' }, signOut: vi.fn() }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/settings?month=2026-07-01']}>
        <SettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  updateSettings.mockResolvedValue(undefined)
  setSalary.mockResolvedValue(undefined)
})

describe('SettingsPage', () => {
  it('shows the existing salary in major units', () => {
    renderPage()
    expect(screen.getByLabelText(/Salary for/)).toHaveValue('5000.00')
  })

  it('saves the salary as integer cents', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText(/Salary for/)
    await user.clear(field)
    await user.type(field, '6250.50')
    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(setSalary).toHaveBeenCalledWith({ month: '2026-07-01', amountCents: 625050 })
  })

  it('rejects an invalid salary', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText(/Salary for/)
    await user.clear(field)
    await user.type(field, 'abc')
    await user.click(screen.getByRole('button', { name: 'Save salary' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(setSalary).not.toHaveBeenCalled()
  })

  it('previews the split of this month at the current percentage', () => {
    renderPage()
    // salary 5000.00, nothing spent in the mock → remaining 5000.00, 60/40
    expect(screen.getByTestId('save-preview')).toHaveTextContent('$3,000.00')
    expect(screen.getByTestId('fun-preview')).toHaveTextContent('$2,000.00')
  })

  it('shows the fun share as the complement of the save share', () => {
    renderPage()
    expect(screen.getByTestId('fun-percent')).toHaveTextContent('40')
  })

  it('updates the preview as the percentage changes, before saving', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '75')

    expect(screen.getByTestId('save-preview')).toHaveTextContent('$3,750.00')
    expect(screen.getByTestId('fun-preview')).toHaveTextContent('$1,250.00')
    expect(updateSettings).not.toHaveBeenCalled()
  })

  it('saves the save percentage', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '75')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(updateSettings).toHaveBeenCalledWith({
      currency: 'USD',
      locale: 'en-US',
      save_percent: 75,
    })
  })

  it('rejects a percentage above 100', async () => {
    const user = userEvent.setup()
    renderPage()

    const slider = screen.getByLabelText('Save percentage')
    await user.clear(slider)
    await user.type(slider, '150')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Enter 0 to 100')).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/settings/SettingsPage.test.tsx`
Expected: FAIL — cannot resolve `./SettingsPage`.

- [ ] **Step 4: Implement the settings page**

`src/features/settings/SettingsPage.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount, formatMoney } from '@/lib/money'
import { monthLabel } from '@/lib/dates'
import { splitRemaining } from '@/domain/savings'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useAuth } from '@/features/auth/AuthProvider'
import { useSettings, useUpdateSettings } from './useSettings'
import { useSalary, useSetSalary } from './useSalary'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'SEK', 'AED']

export function SettingsPage() {
  const { month } = useMonthParam()
  const { user, signOut } = useAuth()

  const { data: settings, isLoading: settingsLoading } = useSettings()
  const { data: salaryCents, isLoading: salaryLoading } = useSalary(month)
  const updateSettings = useUpdateSettings()
  const setSalary = useSetSalary()

  const [salaryInput, setSalaryInput] = useState('')
  const [salaryError, setSalaryError] = useState<string | null>(null)

  const [currency, setCurrency] = useState('USD')
  const [saveInput, setSaveInput] = useState('60')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (salaryCents !== undefined) setSalaryInput((salaryCents / 100).toFixed(2))
  }, [salaryCents])

  useEffect(() => {
    if (!settings) return
    setCurrency(settings.currency)
    setSaveInput(String(settings.save_percent))
  }, [settings])

  if (settingsLoading || salaryLoading || !settings) return <p className="text-muted">Loading…</p>

  const parsePercent = () => {
    const pct = Number(saveInput)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error('Enter 0 to 100')
    return Math.round(pct)
  }

  // The preview uses the salary alone — settings has no expense figure, and the
  // dashboard is where the live, spend-adjusted split lives.
  let previewPercent = settings.save_percent
  try {
    previewPercent = parsePercent()
  } catch {
    /* keep the last valid percentage while the field is mid-edit */
  }
  const preview = splitRemaining(salaryCents ?? 0, 0, previewPercent)

  const onSaveSalary = async () => {
    setSalaryError(null)
    try {
      await setSalary.mutateAsync({ month, amountCents: parseAmount(salaryInput) })
    } catch (err) {
      setSalaryError((err as Error).message)
    }
  }

  const onSaveSettings = async () => {
    setSaveError(null)
    try {
      await updateSettings.mutateAsync({
        currency,
        locale: settings.locale,
        save_percent: parsePercent(),
      })
    } catch (err) {
      setSaveError((err as Error).message)
    }
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">Settings</h1>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">Income</h2>
        <Input
          label={`Salary for ${monthLabel(month)}`}
          inputMode="decimal"
          value={salaryInput}
          error={salaryError ?? undefined}
          onChange={(e) => setSalaryInput(e.target.value)}
        />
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

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/settings/SettingsPage.test.tsx`
Expected: PASS, 8 tests.

- [ ] **Step 6: Wire the route**

In `src/App.tsx`, replace the settings stub with `<Route path="/settings" element={<SettingsPage />} />` and import `SettingsPage`.

Also add `/settings` to `MONTH_SCOPED` in `src/components/AppShell.tsx`, since the salary field is month-scoped:

```ts
const MONTH_SCOPED = ['/', '/expenses', '/budgets', '/settings']
```

- [ ] **Step 7: Verify in the browser**

Run: `npm run dev`
Expected: `/settings` shows salary 0.00 for the current month; entering 5000 and saving persists across reload; switching the month with the header switcher shows an independent salary; the default 60% shows a $3,000.00 / $2,000.00 split with "Fun money gets the remaining 40%"; dragging to 75% updates the preview live to $3,750.00 / $1,250.00 before you save.

- [ ] **Step 8: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add settings, save/fun split, and per-month salary"
```

---

## Task 10: Expenses

**Files:**
- Create: `src/features/expenses/useExpenses.ts`, `src/features/expenses/ExpenseForm.tsx`, `src/features/expenses/ExpenseList.tsx`, `src/features/expenses/ExpensesPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/expenses/ExpenseForm.test.tsx`, `src/features/expenses/ExpenseList.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `ExpenseWithCategory`, `parseAmount`, `todayISO`, `addMonths`, `useCategories`, `useSettings`, `Sheet`, `Money`, `EmptyState`
- Produces:
  - `useExpenses(month): UseQueryResult<ExpenseWithCategory[]>` — expenses in the month, newest first; query key `['expenses', month]`
  - `useCreateExpense()`, `useUpdateExpense()`, `useDeleteExpense()` — all invalidate `['expenses']` and `['dashboard']`
  - `<ExpenseForm expense? defaultDate onDone />`
  - `<ExpenseList expenses currency locale onEdit onDelete />` — groups by day with per-day subtotals

- [ ] **Step 1: Write the expense queries**

`src/features/expenses/useExpenses.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { addMonths, type MonthKey } from '@/lib/dates'
import type { ExpenseWithCategory } from '@/lib/types'

export const expensesKey = (month: MonthKey) => ['expenses', month] as const

export function useExpenses(month: MonthKey) {
  return useQuery({
    queryKey: expensesKey(month),
    queryFn: async (): Promise<ExpenseWithCategory[]> => {
      const { data, error } = await supabase
        .from('expenses')
        .select('*, category:categories(id, name, color)')
        .gte('occurred_on', month)
        .lt('occurred_on', addMonths(month, 1))
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ExpenseWithCategory[]
    },
  })
}

function useInvalidateExpenses() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ['expenses'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export type ExpenseInput = {
  category_id: string
  amount_cents: number
  occurred_on: string
  note: string | null
}

export function useCreateExpense() {
  const client = useQueryClient()
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async (input: ExpenseInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by — a database trigger force-sets it and overwrites any client value.
      const { error } = await supabase.from('expenses').insert({
        ...input,
        household_id: householdId,
      })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateExpense() {
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async ({ id, ...changes }: ExpenseInput & { id: string }) => {
      const { error } = await supabase.from('expenses').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteExpense() {
  const invalidate = useInvalidateExpenses()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('expenses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

- [ ] **Step 2: Write the failing expense form test**

`src/features/expenses/ExpenseForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ExpenseForm } from './ExpenseForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useExpenses', () => ({
  useCreateExpense: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateExpense: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [
      { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' },
    ],
    isLoading: false,
  }),
}))

function renderForm(props: Parameters<typeof ExpenseForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ExpenseForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('ExpenseForm', () => {
  it('defaults the date to the supplied default', () => {
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })
    expect(screen.getByLabelText('Date')).toHaveValue('2026-07-26')
  })

  it('creates an expense with cents, category, and date', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone })

    await user.type(screen.getByLabelText('Amount'), '24.99')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-groceries')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: 2499,
      category_id: 'cat-groceries',
      occurred_on: '2026-07-26',
      note: null,
    })
    expect(onDone).toHaveBeenCalled()
  })

  it('stores a trimmed note when one is entered', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '10')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.type(screen.getByLabelText('Note (optional)'), '  weekly shop  ')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith(
      expect.objectContaining({ note: 'weekly shop' }),
    )
  })

  it('rejects a zero amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '0')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Amount must be more than zero')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), 'abc')
    await user.selectOptions(screen.getByLabelText('Category'), 'cat-rent')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('requires a category', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '10')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Pick a category')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('edits an existing expense', async () => {
    const user = userEvent.setup()
    renderForm({
      expense: {
        id: 'exp-1',
        household_id: 'h-1',
        category_id: 'cat-groceries',
        amount_cents: 2499,
        occurred_on: '2026-07-20',
        note: 'shop',
        recurring_rule_id: null,
        created_at: '2026-07-20T10:00:00Z',
        category: { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    expect(screen.getByLabelText('Amount')).toHaveValue('24.99')

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '30')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 'exp-1',
      amount_cents: 3000,
      category_id: 'cat-groceries',
      occurred_on: '2026-07-20',
      note: 'shop',
    })
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/expenses/ExpenseForm.test.tsx`
Expected: FAIL — cannot resolve `./ExpenseForm`.

- [ ] **Step 4: Implement the expense form**

`src/features/expenses/ExpenseForm.tsx`:

```tsx
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount } from '@/lib/money'
import type { ExpenseWithCategory } from '@/lib/types'
import { useCategories } from '@/features/categories/useCategories'
import { useCreateExpense, useUpdateExpense } from './useExpenses'

type Props = {
  expense?: ExpenseWithCategory
  defaultDate: string
  onDone: () => void
}

export function ExpenseForm({ expense, defaultDate, onDone }: Props) {
  const { data: categories } = useCategories()
  const create = useCreateExpense()
  const update = useUpdateExpense()

  const [amount, setAmount] = useState(expense ? (expense.amount_cents / 100).toFixed(2) : '')
  const [categoryId, setCategoryId] = useState(expense?.category_id ?? '')
  const [date, setDate] = useState(expense?.occurred_on ?? defaultDate)
  const [note, setNote] = useState(expense?.note ?? '')

  const [amountError, setAmountError] = useState<string | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAmountError(null)
    setCategoryError(null)
    setServerError(null)

    let cents: number
    try {
      cents = parseAmount(amount)
    } catch (err) {
      setAmountError((err as Error).message)
      return
    }
    if (cents <= 0) {
      setAmountError('Amount must be more than zero')
      return
    }
    if (!categoryId) {
      setCategoryError('Pick a category')
      return
    }

    const payload = {
      amount_cents: cents,
      category_id: categoryId,
      occurred_on: date,
      note: note.trim() === '' ? null : note.trim(),
    }

    try {
      if (expense) {
        await update.mutateAsync({ id: expense.id, ...payload })
      } else {
        await create.mutateAsync(payload)
      }
      onDone()
    } catch (err) {
      setServerError((err as Error).message || 'Could not save the expense')
    }
  }

  const pending = create.isPending || update.isPending

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label="Amount"
        inputMode="decimal"
        autoFocus
        value={amount}
        error={amountError ?? undefined}
        onChange={(e) => setAmount(e.target.value)}
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="category" className="text-sm font-medium">Category</label>
        <select
          id="category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          aria-invalid={categoryError ? true : undefined}
          className="rounded-lg border border-slate-300 px-3 py-2.5"
        >
          <option value="">Select…</option>
          {categories?.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        {categoryError && <p role="alert" className="text-sm text-bad">{categoryError}</p>}
      </div>

      <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Input
        label="Note (optional)"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">{serverError}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={pending}>Save</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/expenses/ExpenseForm.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 6: Write the failing expense list test**

`src/features/expenses/ExpenseList.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ExpenseList } from './ExpenseList'
import type { ExpenseWithCategory } from '@/lib/types'

const groceries = { id: 'cat-1', name: 'Groceries', color: '#12a150' }
const rent = { id: 'cat-2', name: 'Rent', color: '#3b6ef6' }

const expenses: ExpenseWithCategory[] = [
  {
    id: 'e1', household_id: 'h', category_id: 'cat-1', amount_cents: 2500,
    occurred_on: '2026-07-20', note: 'Market', recurring_rule_id: null,
    created_at: '2026-07-20T12:00:00Z', category: groceries,
  },
  {
    id: 'e2', household_id: 'h', category_id: 'cat-1', amount_cents: 1500,
    occurred_on: '2026-07-20', note: null, recurring_rule_id: null,
    created_at: '2026-07-20T09:00:00Z', category: groceries,
  },
  {
    id: 'e3', household_id: 'h', category_id: 'cat-2', amount_cents: 80000,
    occurred_on: '2026-07-01', note: 'Rent', recurring_rule_id: 'rule-1',
    created_at: '2026-07-01T00:00:00Z', category: rent,
  },
]

const props = { currency: 'USD', locale: 'en-US', onEdit: vi.fn(), onDelete: vi.fn() }

describe('ExpenseList', () => {
  it('groups expenses by day', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getAllByRole('group')).toHaveLength(2)
  })

  it('shows a subtotal per day', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    const firstDay = screen.getAllByRole('group')[0]
    expect(within(firstDay).getByTestId('day-subtotal')).toHaveTextContent('$40.00')
  })

  it('renders every expense', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('marks recurring expenses', () => {
    render(<ExpenseList expenses={expenses} {...props} />)
    expect(screen.getByTitle('Generated from a recurring rule')).toBeInTheDocument()
  })

  it('calls onEdit with the expense', async () => {
    const onEdit = vi.fn()
    const user = userEvent.setup()
    render(<ExpenseList expenses={expenses} {...props} onEdit={onEdit} />)

    await user.click(screen.getAllByRole('button', { name: /Edit/ })[0])
    expect(onEdit).toHaveBeenCalledWith(expenses[0])
  })

  it('calls onDelete with the expense id', async () => {
    const onDelete = vi.fn()
    const user = userEvent.setup()
    render(<ExpenseList expenses={expenses} {...props} onDelete={onDelete} />)

    await user.click(screen.getAllByRole('button', { name: /Delete/ })[0])
    expect(onDelete).toHaveBeenCalledWith('e1')
  })
})
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `npx vitest run src/features/expenses/ExpenseList.test.tsx`
Expected: FAIL — cannot resolve `./ExpenseList`.

- [ ] **Step 8: Implement the expense list**

`src/features/expenses/ExpenseList.tsx`:

```tsx
import { Money } from '@/components/Money'
import { sumCents } from '@/lib/money'
import type { ExpenseWithCategory } from '@/lib/types'

type Props = {
  expenses: ExpenseWithCategory[]
  currency: string
  locale: string
  onEdit: (expense: ExpenseWithCategory) => void
  onDelete: (id: string) => void
}

function groupByDay(expenses: ExpenseWithCategory[]) {
  const groups = new Map<string, ExpenseWithCategory[]>()
  for (const expense of expenses) {
    const bucket = groups.get(expense.occurred_on) ?? []
    bucket.push(expense)
    groups.set(expense.occurred_on, bucket)
  }
  return [...groups.entries()]
}

export function ExpenseList({ expenses, currency, locale, onEdit, onDelete }: Props) {
  return (
    <div className="flex flex-col gap-4">
      {groupByDay(expenses).map(([day, items]) => (
        <section key={day} role="group" aria-label={day} className="rounded-xl border border-slate-200 bg-white">
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
              {new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' })
                .format(new Date(`${day}T00:00:00`))}
            </h3>
            <span data-testid="day-subtotal" className="text-xs font-medium text-muted">
              <Money cents={sumCents(items.map((i) => i.amount_cents))} currency={currency} locale={locale} />
            </span>
          </header>

          <ul className="divide-y divide-slate-100">
            {items.map((expense) => (
              <li key={expense.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: expense.category?.color ?? '#6b7280' }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {expense.category?.name ?? 'Uncategorized'}
                    {expense.recurring_rule_id && (
                      <span title="Generated from a recurring rule" className="ml-1.5 text-xs text-muted">↻</span>
                    )}
                  </p>
                  {expense.note && <p className="truncate text-xs text-muted">{expense.note}</p>}
                </div>
                <Money
                  cents={expense.amount_cents}
                  currency={currency}
                  locale={locale}
                  className="text-sm font-medium tabular-nums"
                />
                <button
                  type="button"
                  aria-label={`Edit ${expense.category?.name ?? 'expense'}`}
                  onClick={() => onEdit(expense)}
                  className="text-xs text-accent"
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${expense.category?.name ?? 'expense'}`}
                  onClick={() => onDelete(expense.id)}
                  className="text-xs text-muted hover:text-bad"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `npx vitest run src/features/expenses/ExpenseList.test.tsx`
Expected: PASS, 6 tests.

- [ ] **Step 10: Implement the expenses page**

`src/features/expenses/ExpensesPage.tsx`:

```tsx
import { useMemo, useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { sumCents } from '@/lib/money'
import { todayISO, isSameMonth } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import type { ExpenseWithCategory } from '@/lib/types'
import { useExpenses, useDeleteExpense } from './useExpenses'
import { ExpenseForm } from './ExpenseForm'
import { ExpenseList } from './ExpenseList'

export function ExpensesPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const { data: expenses, isLoading, error } = useExpenses(month)
  const remove = useDeleteExpense()

  const [editing, setEditing] = useState<ExpenseWithCategory | 'new' | null>(null)
  const [filter, setFilter] = useState('')

  const visible = useMemo(
    () => (filter ? (expenses ?? []).filter((e) => e.category_id === filter) : expenses ?? []),
    [expenses, filter],
  )

  if (isLoading || !settings) return <p className="text-muted">Loading…</p>
  if (error) return <p role="alert" className="text-bad">Could not load expenses.</p>

  // Adding to a past or future month should default to that month's 1st, not today.
  const defaultDate = isSameMonth(month, new Date()) ? todayISO() : month

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Expenses</h1>
          <p className="text-sm text-muted">
            Total{' '}
            <Money
              cents={sumCents(visible.map((e) => e.amount_cents))}
              currency={settings.currency}
              locale={settings.locale}
              className="font-medium text-ink"
            />
          </p>
        </div>
        <Button onClick={() => setEditing('new')}>Add expense</Button>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="sr-only">Filter by category</span>
        <select
          aria-label="Filter by category"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>

      {visible.length === 0 ? (
        <EmptyState
          title="No expenses this month"
          description="Add your first expense to see it broken down on the dashboard."
          action={<Button onClick={() => setEditing('new')}>Add expense</Button>}
        />
      ) : (
        <ExpenseList
          expenses={visible}
          currency={settings.currency}
          locale={settings.locale}
          onEdit={setEditing}
          onDelete={(id) => remove.mutate(id)}
        />
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New expense' : 'Edit expense'}
        onClose={() => setEditing(null)}
      >
        <ExpenseForm
          expense={editing && editing !== 'new' ? editing : undefined}
          defaultDate={defaultDate}
          onDone={() => setEditing(null)}
        />
      </Sheet>
    </section>
  )
}
```

- [ ] **Step 11: Wire the route and verify**

Replace the expenses stub in `src/App.tsx` with `<Route path="/expenses" element={<ExpensesPage />} />` and import it.

Run: `npm run dev`
Expected: adding three expenses on two different dates groups them by day with correct subtotals; the total updates; the category filter narrows the list; editing changes the amount; deleting removes the row; switching months shows an empty state.

- [ ] **Step 12: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add expense entry, listing, editing, and deletion"
```

---

## Task 11: Recurring rules

**Files:**
- Create: `src/features/recurring/useRecurringRules.ts`, `src/features/recurring/RecurringForm.tsx`, `src/features/recurring/RecurringPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/recurring/RecurringForm.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `RecurringRule`, `parseAmount`, `useCategories`, `useSettings`, `Sheet`
- Produces:
  - `useRecurringRules(): UseQueryResult<RecurringRule[]>` — query key `['recurring']`
  - `useCreateRule()`, `useUpdateRule()`, `useDeleteRule()`
  - `<RecurringForm rule? onDone />`

Materialization is *not* triggered here. Task 13's `useMonthDashboard` calls the
`ensure_recurring_materialized` RPC as part of loading a month, which is the only place
a month is opened. Adding a second trigger would be redundant.

- [ ] **Step 1: Write the recurring queries**

`src/features/recurring/useRecurringRules.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { RecurringRule } from '@/lib/types'

export const recurringKey = ['recurring'] as const

export function useRecurringRules() {
  return useQuery({
    queryKey: recurringKey,
    queryFn: async (): Promise<RecurringRule[]> => {
      const { data, error } = await supabase
        .from('recurring_rules')
        .select('*')
        .order('day_of_month')
      if (error) throw error
      return data ?? []
    },
  })
}

export type RuleInput = {
  category_id: string
  label: string
  amount_cents: number
  day_of_month: number
  start_month: string
  end_month: string | null
  is_active: boolean
}

function useInvalidateRules() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: recurringKey })
    client.invalidateQueries({ queryKey: ['expenses'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export function useCreateRule() {
  const client = useQueryClient()
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async (input: RuleInput) => {
      const householdId = await getHouseholdId(client)

      const { error } = await supabase
        .from('recurring_rules')
        .insert({ ...input, household_id: householdId })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async ({ id, ...changes }: RuleInput & { id: string }) => {
      const { error } = await supabase.from('recurring_rules').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteRule() {
  const invalidate = useInvalidateRules()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recurring_rules').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

- [ ] **Step 2: Write the failing recurring form test**

`src/features/recurring/RecurringForm.test.tsx`:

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
    })
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/recurring/RecurringForm.test.tsx`
Expected: FAIL — cannot resolve `./RecurringForm`.

- [ ] **Step 4: Implement the recurring form**

`src/features/recurring/RecurringForm.tsx`:

```tsx
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount } from '@/lib/money'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useCategories } from '@/features/categories/useCategories'
import type { RecurringRule } from '@/lib/types'
import { useCreateRule, useUpdateRule } from './useRecurringRules'

export function RecurringForm({ rule, onDone }: { rule?: RecurringRule; onDone: () => void }) {
  const { month } = useMonthParam()
  const { data: categories } = useCategories()
  const create = useCreateRule()
  const update = useUpdateRule()

  const [label, setLabel] = useState(rule?.label ?? '')
  const [amount, setAmount] = useState(rule ? (rule.amount_cents / 100).toFixed(2) : '')
  const [categoryId, setCategoryId] = useState(rule?.category_id ?? '')
  const [day, setDay] = useState(String(rule?.day_of_month ?? 1))
  const [active, setActive] = useState(rule?.is_active ?? true)

  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}

    if (label.trim() === '') next.label = 'Enter a label'

    let cents = 0
    try {
      cents = parseAmount(amount)
      if (cents <= 0) next.amount = 'Amount must be more than zero'
    } catch (err) {
      next.amount = (err as Error).message
    }

    if (!categoryId) next.category = 'Pick a category'

    const dayNumber = Number(day)
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 28) {
      next.day = 'Pick a day from 1 to 28'
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return

    const payload = {
      label: label.trim(),
      amount_cents: cents,
      category_id: categoryId,
      day_of_month: dayNumber,
      // A new rule starts in the month you are viewing; editing never moves it.
      start_month: rule?.start_month ?? month,
      end_month: rule?.end_month ?? null,
      is_active: active,
    }

    try {
      if (rule) {
        await update.mutateAsync({ id: rule.id, ...payload })
      } else {
        await create.mutateAsync(payload)
      }
      onDone()
    } catch (err) {
      setErrors({ server: (err as Error).message || 'Could not save the rule' })
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input label="Label" autoFocus value={label} error={errors.label} onChange={(e) => setLabel(e.target.value)} />
      <Input label="Amount" inputMode="decimal" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="rule-category" className="text-sm font-medium">Category</label>
        <select
          id="rule-category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2.5"
        >
          <option value="">Select…</option>
          {categories?.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {errors.category && <p role="alert" className="text-sm text-bad">{errors.category}</p>}
      </div>

      <Input
        label="Day of month"
        type="number"
        min={1}
        max={28}
        value={day}
        error={errors.day}
        onChange={(e) => setDay(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">Days are capped at 28 so the rule lands in every month.</p>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Active
      </label>

      {errors.server && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">{errors.server}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>Save</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/recurring/RecurringForm.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 6: Implement the recurring page**

`src/features/recurring/RecurringPage.tsx`:

```tsx
import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { useSettings } from '@/features/settings/useSettings'
import { useCategories } from '@/features/categories/useCategories'
import type { RecurringRule } from '@/lib/types'
import { useRecurringRules, useDeleteRule } from './useRecurringRules'
import { RecurringForm } from './RecurringForm'

export function RecurringPage() {
  const { data: rules, isLoading } = useRecurringRules()
  const { data: settings } = useSettings()
  const { data: categories } = useCategories()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null)

  if (isLoading || !settings) return <p className="text-muted">Loading…</p>

  const nameOf = (id: string) => categories?.find((c) => c.id === id)?.name ?? 'Unknown'

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Recurring expenses</h1>
        <Button onClick={() => setEditing('new')}>Add rule</Button>
      </div>

      {rules?.length === 0 ? (
        <EmptyState
          title="No recurring expenses"
          description="Add rent, subscriptions, or loan payments once and they appear automatically each month."
          action={<Button onClick={() => setEditing('new')}>Add rule</Button>}
        />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rules?.map((rule) => (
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
              <button type="button" onClick={() => setEditing(rule)} className="text-xs text-accent">Edit</button>
              <button
                type="button"
                onClick={() => remove.mutate(rule.id)}
                className="text-xs text-muted hover:text-bad"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-muted">
        Deleting a rule stops future months. Expenses it already generated stay put — edit or delete
        those from the Expenses page.
      </p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New recurring expense' : 'Edit recurring expense'}
        onClose={() => setEditing(null)}
      >
        <RecurringForm rule={editing && editing !== 'new' ? editing : undefined} onDone={() => setEditing(null)} />
      </Sheet>
    </section>
  )
}
```

- [ ] **Step 7: Wire the route and verify**

Replace the recurring stub in `src/App.tsx` with `<Route path="/recurring" element={<RecurringPage />} />` and import it.

Run: `npm run dev`
Expected: adding a "Rent" rule for 800 on day 1 lists it; the Expenses page does not yet show it — Task 13 wires materialization into the dashboard load. Verify the RPC manually meanwhile:

```bash
psql "$(supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" \
  -c "select public.ensure_recurring_materialized('2026-07-01');"
```

This returns 0 under `psql` because `auth.uid()` is null there — that is expected. The browser path is verified in Task 13.

- [ ] **Step 8: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add recurring expense rules"
```

---

## Task 12: Budgets

**Files:**
- Create: `src/features/budgets/useBudgets.ts`, `src/features/budgets/BudgetsPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/budgets/BudgetsPage.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `Budget`, `parseAmount`, `addMonths`, `useCategories`, `useSettings`, `useMonthParam`
- Produces:
  - `useBudgets(month): UseQueryResult<Budget[]>` — query key `['budgets', month]`
  - `useSetBudget()` — mutation taking `{ month, categoryId, amountCents }`; upserts, or deletes the row when the amount is 0
  - `useCopyBudgets()` — mutation taking `{ from, to }`, copying every budget row between months

- [ ] **Step 1: Write the budget queries**

`src/features/budgets/useBudgets.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Budget } from '@/lib/types'
import type { MonthKey } from '@/lib/dates'

export const budgetsKey = (month: MonthKey) => ['budgets', month] as const

export function useBudgets(month: MonthKey) {
  return useQuery({
    queryKey: budgetsKey(month),
    queryFn: async (): Promise<Budget[]> => {
      const { data, error } = await supabase.from('budgets').select('*').eq('month', month)
      if (error) throw error
      return data ?? []
    },
  })
}

function useInvalidateBudgets() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: ['budgets'] })
    client.invalidateQueries({ queryKey: ['dashboard'] })
  }
}

export function useSetBudget() {
  const client = useQueryClient()
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: async ({
      month,
      categoryId,
      amountCents,
    }: {
      month: MonthKey
      categoryId: string
      amountCents: number
    }) => {
      // A zero budget is the absence of a budget, not a cap of zero.
      if (amountCents === 0) {
        const { error } = await supabase
          .from('budgets')
          .delete()
          .eq('month', month)
          .eq('category_id', categoryId)
        if (error) throw error
        return
      }

      const { error } = await supabase.from('budgets').upsert(
        {
          household_id: await getHouseholdId(client),
          category_id: categoryId,
          month,
          amount_cents: amountCents,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'household_id,category_id,month' },
      )
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useCopyBudgets() {
  const client = useQueryClient()
  const invalidate = useInvalidateBudgets()
  return useMutation({
    mutationFn: async ({ from, to }: { from: MonthKey; to: MonthKey }): Promise<number> => {
      const { data: source, error: readError } = await supabase
        .from('budgets')
        .select('category_id, amount_cents')
        .eq('month', from)
      if (readError) throw readError
      if (!source || source.length === 0) return 0

      const hid = await getHouseholdId(client)
      const { error } = await supabase.from('budgets').upsert(
        source.map((row) => ({
          household_id: hid,
          category_id: row.category_id,
          month: to,
          amount_cents: row.amount_cents,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'household_id,category_id,month' },
      )
      if (error) throw error
      return source.length
    },
    onSuccess: invalidate,
  })
}
```

- [ ] **Step 2: Write the failing budgets page test**

`src/features/budgets/BudgetsPage.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BudgetsPage } from './BudgetsPage'

const setBudget = vi.fn()
const copyBudgets = vi.fn()

vi.mock('./useBudgets', () => ({
  useBudgets: () => ({
    data: [
      { id: 'b1', household_id: 'h', category_id: 'cat-groceries', month: '2026-07-01', amount_cents: 40000 },
    ],
    isLoading: false,
  }),
  useSetBudget: () => ({ mutateAsync: setBudget, isPending: false }),
  useCopyBudgets: () => ({ mutateAsync: copyBudgets, isPending: false }),
}))

vi.mock('@/features/categories/useCategories', () => ({
  useCategories: () => ({
    data: [
      { id: 'cat-groceries', name: 'Groceries', color: '#12a150' },
      { id: 'cat-rent', name: 'Rent', color: '#3b6ef6' },
    ],
    isLoading: false,
  }),
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/budgets?month=2026-07-01']}>
        <BudgetsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  setBudget.mockResolvedValue(undefined)
  copyBudgets.mockResolvedValue(1)
})

describe('BudgetsPage', () => {
  it('lists every live category', () => {
    renderPage()
    expect(screen.getByLabelText('Groceries budget')).toBeInTheDocument()
    expect(screen.getByLabelText('Rent budget')).toBeInTheDocument()
  })

  it('prefills the existing budget in major units', () => {
    renderPage()
    expect(screen.getByLabelText('Groceries budget')).toHaveValue('400.00')
  })

  it('leaves an unbudgeted category blank', () => {
    renderPage()
    expect(screen.getByLabelText('Rent budget')).toHaveValue('')
  })

  it('saves a budget as integer cents', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Rent budget')
    await user.type(field, '850')
    await user.tab()

    expect(setBudget).toHaveBeenCalledWith({
      month: '2026-07-01',
      categoryId: 'cat-rent',
      amountCents: 85000,
    })
  })

  it('clearing a budget removes it', async () => {
    const user = userEvent.setup()
    renderPage()

    const field = screen.getByLabelText('Groceries budget')
    await user.clear(field)
    await user.tab()

    expect(setBudget).toHaveBeenCalledWith({
      month: '2026-07-01',
      categoryId: 'cat-groceries',
      amountCents: 0,
    })
  })

  it('copies budgets from the previous month', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: /Copy from June 2026/ }))

    expect(copyBudgets).toHaveBeenCalledWith({ from: '2026-06-01', to: '2026-07-01' })
  })

  it('shows the total budgeted', () => {
    renderPage()
    expect(screen.getByTestId('budget-total')).toHaveTextContent('$400.00')
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/budgets/BudgetsPage.test.tsx`
Expected: FAIL — cannot resolve `./BudgetsPage`.

- [ ] **Step 4: Implement the budgets page**

`src/features/budgets/BudgetsPage.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { Button } from '@/components/Button'
import { Money } from '@/components/Money'
import { parseAmount, sumCents } from '@/lib/money'
import { addMonths, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import { useBudgets, useSetBudget, useCopyBudgets } from './useBudgets'

export function BudgetsPage() {
  const { month } = useMonthParam()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const { data: budgets, isLoading } = useBudgets(month)
  const setBudget = useSetBudget()
  const copyBudgets = useCopyBudgets()

  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!budgets || !categories) return
    const next: Record<string, string> = {}
    for (const category of categories) {
      const existing = budgets.find((b) => b.category_id === category.id)
      next[category.id] = existing ? (existing.amount_cents / 100).toFixed(2) : ''
    }
    setDrafts(next)
  }, [budgets, categories])

  if (isLoading || !settings || !categories) return <p className="text-muted">Loading…</p>

  const previous = addMonths(month, -1)

  // Budgets save on blur so a whole month can be filled in without hunting for a button.
  const commit = async (categoryId: string) => {
    const raw = drafts[categoryId] ?? ''
    setErrors((e) => ({ ...e, [categoryId]: '' }))

    let cents = 0
    if (raw.trim() !== '') {
      try {
        cents = parseAmount(raw)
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
      setErrors((e) => ({ ...e, [categoryId]: (err as Error).message }))
    }
  }

  const onCopy = async () => {
    setNotice(null)
    const copied = await copyBudgets.mutateAsync({ from: previous, to: month })
    setNotice(copied === 0 ? `No budgets set in ${monthLabel(previous)}.` : `Copied ${copied} budgets.`)
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Budgets</h1>
          <p className="text-sm text-muted">
            Total budgeted{' '}
            <span data-testid="budget-total" className="font-medium text-ink">
              <Money
                cents={sumCents((budgets ?? []).map((b) => b.amount_cents))}
                currency={settings.currency}
                locale={settings.locale}
              />
            </span>
          </p>
        </div>
        <Button variant="secondary" onClick={onCopy} disabled={copyBudgets.isPending}>
          Copy from {monthLabel(previous)}
        </Button>
      </div>

      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}

      <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {categories.map((category) => (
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

      <p className="text-xs text-muted">Budgets are per month. Leave a category blank for no cap.</p>
    </section>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/budgets/BudgetsPage.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 6: Wire the route and verify**

Replace the budgets stub in `src/App.tsx` with `<Route path="/budgets" element={<BudgetsPage />} />` and import it.

Run: `npm run dev`
Expected: entering 400 against Groceries and clicking away persists it across reload; clearing it removes it; switching to next month shows blanks; "Copy from …" fills them in.

- [ ] **Step 7: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add per-category monthly budgets"
```

---

## Task 12b: Savings entries and balance

**Files:**
- Create: `src/features/savings/useSavingsEntries.ts`, `src/features/savings/useSavingsBalance.ts`, `src/features/savings/SavingsEntryForm.tsx`, `src/features/savings/SavingsPage.tsx`
- Modify: `src/App.tsx`, `src/components/AppShell.tsx`
- Test: `src/features/savings/SavingsEntryForm.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `SavingsEntry`, `SavingsBalance`, `parseAmount`, `todayISO`, `Sheet`, `Money`, `EmptyState`
- Produces:
  - `useSavingsEntries(): UseQueryResult<SavingsEntry[]>` — newest first; query key `['savings-entries']`
  - `useCreateSavingsEntry()`, `useUpdateSavingsEntry()`, `useDeleteSavingsEntry()` — all invalidate `['savings-entries']` and `['savings-balance']`
  - `useSavingsBalance(month): UseQueryResult<SavingsBalance>` — query key `['savings-balance', month]`
  - `<SavingsEntryForm entry? onDone />` — amount may be negative for a withdrawal

- [ ] **Step 1: Write the savings queries**

`src/features/savings/useSavingsEntries.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { SavingsEntry } from '@/lib/types'

export const savingsEntriesKey = ['savings-entries'] as const

export function useSavingsEntries() {
  return useQuery({
    queryKey: savingsEntriesKey,
    queryFn: async (): Promise<SavingsEntry[]> => {
      const { data, error } = await supabase
        .from('savings_entries')
        .select('*')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

export type SavingsEntryInput = {
  occurred_on: string
  amount_cents: number
  note: string | null
}

function useInvalidateSavings() {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: savingsEntriesKey })
    client.invalidateQueries({ queryKey: ['savings-balance'] })
  }
}

export function useCreateSavingsEntry() {
  const client = useQueryClient()
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async (input: SavingsEntryInput) => {
      const householdId = await getHouseholdId(client)

      // No created_by — a database trigger force-sets it and overwrites any client value.
      const { error } = await supabase.from('savings_entries').insert({
        ...input,
        household_id: householdId,
      })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useUpdateSavingsEntry() {
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async ({ id, ...changes }: SavingsEntryInput & { id: string }) => {
      const { error } = await supabase.from('savings_entries').update(changes).eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}

export function useDeleteSavingsEntry() {
  const invalidate = useInvalidateSavings()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('savings_entries').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
}
```

`src/features/savings/useSavingsBalance.ts`:

```ts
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
```

- [ ] **Step 2: Write the failing savings entry form test**

`src/features/savings/SavingsEntryForm.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SavingsEntryForm } from './SavingsEntryForm'

const createMutate = vi.fn()
const updateMutate = vi.fn()

vi.mock('./useSavingsEntries', () => ({
  useCreateSavingsEntry: () => ({ mutateAsync: createMutate, isPending: false }),
  useUpdateSavingsEntry: () => ({ mutateAsync: updateMutate, isPending: false }),
}))

function renderForm(props: Parameters<typeof SavingsEntryForm>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SavingsEntryForm {...props} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  createMutate.mockResolvedValue(undefined)
  updateMutate.mockResolvedValue(undefined)
})

describe('SavingsEntryForm', () => {
  it('records a deposit as a positive amount', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone })

    await user.type(screen.getByLabelText('Amount'), '500')
    await user.type(screen.getByLabelText('Note (optional)'), 'Bonus')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: 50000,
      occurred_on: '2026-07-26',
      note: 'Bonus',
    })
    expect(onDone).toHaveBeenCalled()
  })

  it('records a withdrawal as a negative amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.click(screen.getByRole('radio', { name: 'Withdrawal' }))
    await user.type(screen.getByLabelText('Amount'), '200')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(createMutate).toHaveBeenCalledWith({
      amount_cents: -20000,
      occurred_on: '2026-07-26',
      note: null,
    })
  })

  it('defaults to a deposit', () => {
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })
    expect(screen.getByRole('radio', { name: 'Deposit' })).toBeChecked()
  })

  it('rejects a zero amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), '0')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Amount must be more than zero')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('rejects a non-numeric amount', async () => {
    const user = userEvent.setup()
    renderForm({ defaultDate: '2026-07-26', onDone: vi.fn() })

    await user.type(screen.getByLabelText('Amount'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Enter a valid amount')).toBeInTheDocument()
    expect(createMutate).not.toHaveBeenCalled()
  })

  it('loads a negative entry as a withdrawal with a positive field', () => {
    renderForm({
      entry: {
        id: 's1',
        household_id: 'h',
        occurred_on: '2026-07-10',
        amount_cents: -20000,
        note: 'Car repair',
        created_at: '2026-07-10T00:00:00Z',
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    expect(screen.getByRole('radio', { name: 'Withdrawal' })).toBeChecked()
    expect(screen.getByLabelText('Amount')).toHaveValue('200.00')
  })

  it('edits an existing entry', async () => {
    const user = userEvent.setup()
    renderForm({
      entry: {
        id: 's1',
        household_id: 'h',
        occurred_on: '2026-07-10',
        amount_cents: 50000,
        note: 'Bonus',
        created_at: '2026-07-10T00:00:00Z',
      },
      defaultDate: '2026-07-26',
      onDone: vi.fn(),
    })

    const amount = screen.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '600')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateMutate).toHaveBeenCalledWith({
      id: 's1',
      amount_cents: 60000,
      occurred_on: '2026-07-10',
      note: 'Bonus',
    })
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/savings/SavingsEntryForm.test.tsx`
Expected: FAIL — cannot resolve `./SavingsEntryForm`.

- [ ] **Step 4: Implement the savings entry form**

`src/features/savings/SavingsEntryForm.tsx`:

```tsx
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount } from '@/lib/money'
import type { SavingsEntry } from '@/lib/types'
import { useCreateSavingsEntry, useUpdateSavingsEntry } from './useSavingsEntries'

type Props = {
  entry?: SavingsEntry
  defaultDate: string
  onDone: () => void
}

type Direction = 'deposit' | 'withdrawal'

export function SavingsEntryForm({ entry, defaultDate, onDone }: Props) {
  const create = useCreateSavingsEntry()
  const update = useUpdateSavingsEntry()

  // The sign lives in the radio, so the amount field is always a positive number.
  const [direction, setDirection] = useState<Direction>(
    entry && entry.amount_cents < 0 ? 'withdrawal' : 'deposit',
  )
  const [amount, setAmount] = useState(
    entry ? (Math.abs(entry.amount_cents) / 100).toFixed(2) : '',
  )
  const [date, setDate] = useState(entry?.occurred_on ?? defaultDate)
  const [note, setNote] = useState(entry?.note ?? '')

  const [amountError, setAmountError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setAmountError(null)
    setServerError(null)

    let cents: number
    try {
      cents = parseAmount(amount)
    } catch (err) {
      setAmountError((err as Error).message)
      return
    }
    if (cents <= 0) {
      setAmountError('Amount must be more than zero')
      return
    }

    const payload = {
      amount_cents: direction === 'withdrawal' ? -cents : cents,
      occurred_on: date,
      note: note.trim() === '' ? null : note.trim(),
    }

    try {
      if (entry) {
        await update.mutateAsync({ id: entry.id, ...payload })
      } else {
        await create.mutateAsync(payload)
      }
      onDone()
    } catch (err) {
      setServerError((err as Error).message || 'Could not save the entry')
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex gap-4">
        <legend className="mb-1.5 text-sm font-medium">Direction</legend>
        {(['deposit', 'withdrawal'] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm capitalize">
            <input
              type="radio"
              name="direction"
              value={option}
              checked={direction === option}
              onChange={() => setDirection(option)}
            />
            {option}
          </label>
        ))}
      </fieldset>

      <Input
        label="Amount"
        inputMode="decimal"
        autoFocus
        value={amount}
        error={amountError ?? undefined}
        onChange={(e) => setAmount(e.target.value)}
      />
      <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Input
        label="Note (optional)"
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {serverError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">{serverError}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>Save</Button>
      </div>
    </form>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/savings/SavingsEntryForm.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 6: Implement the savings page**

`src/features/savings/SavingsPage.tsx`:

```tsx
import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { todayISO, monthLabel } from '@/lib/dates'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useSettings } from '@/features/settings/useSettings'
import type { SavingsEntry } from '@/lib/types'
import { useSavingsEntries, useDeleteSavingsEntry } from './useSavingsEntries'
import { useSavingsBalance } from './useSavingsBalance'
import { SavingsEntryForm } from './SavingsEntryForm'

export function SavingsPage() {
  const { month } = useMonthParam()
  const { data: settings } = useSettings()
  const { data: balance, isLoading: balanceLoading } = useSavingsBalance(month)
  const { data: entries, isLoading: entriesLoading } = useSavingsEntries()
  const remove = useDeleteSavingsEntry()

  const [editing, setEditing] = useState<SavingsEntry | 'new' | null>(null)

  if (balanceLoading || entriesLoading || !settings || !balance) {
    return <p className="text-muted">Loading…</p>
  }

  const { currency, locale } = settings

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Savings</h1>
        <Button onClick={() => setEditing('new')}>Add entry</Button>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <p className="text-xs uppercase tracking-wide text-muted">
          Balance as of {monthLabel(month, locale)}
        </p>
        <p data-testid="balance-total" className="text-3xl font-semibold tabular-nums">
          <Money cents={balance.total_cents} currency={currency} locale={locale} />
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
            from {monthLabel(month, locale)}, which still moves as you spend.
          </p>
        )}
      </div>

      <h2 className="text-sm font-semibold">Manual entries</h2>

      {entries?.length === 0 ? (
        <EmptyState
          title="No manual entries"
          description="Record money saved from other sources — a bonus, a gift — or a withdrawal."
          action={<Button onClick={() => setEditing('new')}>Add entry</Button>}
        />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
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
              <button
                type="button"
                aria-label={`Edit ${entry.note ?? 'entry'}`}
                onClick={() => setEditing(entry)}
                className="text-xs text-accent"
              >
                Edit
              </button>
              <button
                type="button"
                aria-label={`Delete ${entry.note ?? 'entry'}`}
                onClick={() => remove.mutate(entry.id)}
                className="text-xs text-muted hover:text-bad"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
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
    </section>
  )
}
```

- [ ] **Step 7: Wire the route and navigation**

In `src/App.tsx` add `<Route path="/savings" element={<SavingsPage />} />` and import it.

In `src/components/AppShell.tsx`, add savings to `NAV` after Budgets and to `MONTH_SCOPED`:

```ts
const NAV = [
  { to: '/', label: 'Dashboard' },
  { to: '/expenses', label: 'Expenses' },
  { to: '/budgets', label: 'Budgets' },
  { to: '/savings', label: 'Savings' },
  { to: '/recurring', label: 'Recurring' },
  { to: '/categories', label: 'Categories' },
  { to: '/settings', label: 'Settings' },
]

const MONTH_SCOPED = ['/', '/expenses', '/budgets', '/savings', '/settings']
```

The mobile tab bar renders `NAV.slice(0, 5)` — with seven entries, Categories and Settings are
reachable from the sidebar on desktop and by URL on mobile. Change the slice to
`NAV.slice(0, 4).concat(NAV[6])` so Settings stays on the phone tab bar, and link Categories and
Recurring from the Settings page:

```tsx
{[...NAV.slice(0, 4), NAV[6]].map((item) => (
```

Add to `SettingsPage`, above the Account card:

```tsx
<div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-4">
  <h2 className="text-sm font-semibold">Manage</h2>
  <Link to="/categories" className="text-sm text-accent">Categories</Link>
  <Link to="/recurring" className="text-sm text-accent">Recurring expenses</Link>
</div>
```

with `import { Link } from 'react-router-dom'`.

- [ ] **Step 8: Verify in the browser**

Run: `npm run dev`

1. With a 5000 salary and 1000 spent this month, `/savings` shows a balance of 2400.00 accrued
   (60% of 4000.00), 0.00 manual.
2. Add a deposit of 500 — the balance becomes 2900.00.
3. Add a withdrawal of 200 — the balance becomes 2700.00, shown in red in the list.
4. Add another expense of 100 on the Expenses page, return to `/savings`: accrued drops by 60.00.
5. Switch to last month — the balance excludes this month's contribution and any later entries.

- [ ] **Step 9: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: add savings entries and running balance"
```

---

## Task 13: Dashboard

**Files:**
- Create: `src/features/dashboard/useMonthDashboard.ts`, `src/features/dashboard/SummaryCard.tsx`, `src/features/dashboard/BurnRateCard.tsx`, `src/features/dashboard/CategoryDonut.tsx`, `src/features/dashboard/BudgetBars.tsx`, `src/features/dashboard/SavingsBalanceCard.tsx`, `src/features/dashboard/DashboardPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/dashboard/SummaryCard.test.tsx`, `src/features/dashboard/BurnRateCard.test.tsx`, `src/features/dashboard/BudgetBars.test.tsx`, `src/features/dashboard/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: `DashboardPayload`, `computeBurnRate`, `budgetLevel`, `budgetPercent`, `useSavingsBalance` (Task 12b), `useMonthParam`, `Money`, `EmptyState`
- Produces:
  - `useMonthDashboard(month): UseQueryResult<DashboardPayload>` — query key `['dashboard', month]`; materializes recurring expenses before fetching
  - `<SummaryCard data />`, `<BurnRateCard data today? />`, `<CategoryDonut data />`, `<BudgetBars data />`, `<SavingsBalanceCard month currency locale />`

- [ ] **Step 1: Write the dashboard query**

`src/features/dashboard/useMonthDashboard.ts`:

```ts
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
```

- [ ] **Step 2: Write the failing summary card test**

`src/features/dashboard/SummaryCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SummaryCard } from './SummaryCard'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 200000,
  fixed_cents: 150000,
  variable_cents: 50000,
  save_percent: 60,
  remaining_cents: 300000,
  save_cents: 180000,
  fun_cents: 120000,
  categories: [],
}

describe('SummaryCard', () => {
  it('shows salary, spent, and remaining', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-salary')).toHaveTextContent('$5,000.00')
    expect(screen.getByTestId('summary-spent')).toHaveTextContent('$2,000.00')
    expect(screen.getByTestId('summary-remaining')).toHaveTextContent('$3,000.00')
  })

  it('shows the monthly saving bucket', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-save')).toHaveTextContent('$1,800.00')
  })

  it('shows the monthly fun bucket', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-fun')).toHaveTextContent('$1,200.00')
  })

  it('labels the buckets with their percentages', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByText('Monthly Saving (60%)')).toBeInTheDocument()
    expect(screen.getByText('Monthly Fun (40%)')).toBeInTheDocument()
  })

  it('shows negative remaining when overspent', () => {
    render(
      <SummaryCard
        data={{ ...data, spent_cents: 600000, remaining_cents: -100000, save_cents: 0, fun_cents: 0 }}
      />,
    )
    expect(screen.getByTestId('summary-remaining')).toHaveTextContent('-$1,000.00')
  })

  it('zeroes both buckets when overspent', () => {
    render(
      <SummaryCard
        data={{ ...data, spent_cents: 600000, remaining_cents: -100000, save_cents: 0, fun_cents: 0 }}
      />,
    )
    expect(screen.getByTestId('summary-save')).toHaveTextContent('$0.00')
    expect(screen.getByTestId('summary-fun')).toHaveTextContent('$0.00')
  })

  it('splits fixed and variable spend', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByTestId('summary-fixed')).toHaveTextContent('$1,500.00')
    expect(screen.getByTestId('summary-variable')).toHaveTextContent('$500.00')
  })

  it('renders the split as a proportional bar', () => {
    render(<SummaryCard data={data} />)
    expect(screen.getByRole('img', { name: /60% saving, 40% fun/ })).toBeInTheDocument()
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/features/dashboard/SummaryCard.test.tsx`
Expected: FAIL — cannot resolve `./SummaryCard`.

- [ ] **Step 4: Implement the summary card**

`src/features/dashboard/SummaryCard.tsx`:

```tsx
import { Money } from '@/components/Money'
import type { DashboardPayload } from '@/lib/types'

function Figure({
  label,
  cents,
  currency,
  locale,
  testId,
  tone,
}: {
  label: string
  cents: number
  currency: string
  locale: string
  testId: string
  tone?: 'good' | 'bad'
}) {
  const toneClass = tone === 'bad' ? 'text-bad' : tone === 'good' ? 'text-good' : 'text-ink'
  return (
    <div>
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p data-testid={testId} className={`text-lg font-semibold tabular-nums ${toneClass}`}>
        <Money cents={cents} currency={currency} locale={locale} />
      </p>
    </div>
  )
}

export function SummaryCard({ data }: { data: DashboardPayload }) {
  const { currency, locale, save_percent: savePercent } = data
  const funPercent = 100 - savePercent
  const hasSplit = data.remaining_cents > 0

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid grid-cols-3 gap-4">
        <Figure label="Salary" cents={data.salary_cents} currency={currency} locale={locale} testId="summary-salary" />
        <Figure label="Spent" cents={data.spent_cents} currency={currency} locale={locale} testId="summary-spent" />
        <Figure
          label="Remaining"
          cents={data.remaining_cents}
          currency={currency}
          locale={locale}
          testId="summary-remaining"
          tone={data.remaining_cents < 0 ? 'bad' : undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
        <Figure
          label={`Monthly Saving (${savePercent}%)`}
          cents={data.save_cents}
          currency={currency}
          locale={locale}
          testId="summary-save"
          tone="good"
        />
        <Figure
          label={`Monthly Fun (${funPercent}%)`}
          cents={data.fun_cents}
          currency={currency}
          locale={locale}
          testId="summary-fun"
        />
      </div>

      {hasSplit && (
        <div
          role="img"
          aria-label={`Split of what remains: ${savePercent}% saving, ${funPercent}% fun`}
          className="flex h-2 overflow-hidden rounded-full"
        >
          <div className="bg-good" style={{ width: `${savePercent}%` }} />
          <div className="bg-accent" style={{ width: `${funPercent}%` }} />
        </div>
      )}

      <p className="text-xs text-muted">
        These are recommendations over what is left, not caps — both shrink as you spend.
      </p>

      <div className="flex gap-6 border-t border-slate-100 pt-3 text-xs text-muted">
        <span>
          Fixed{' '}
          <span data-testid="summary-fixed" className="font-medium text-ink">
            <Money cents={data.fixed_cents} currency={currency} locale={locale} />
          </span>
        </span>
        <span>
          Variable{' '}
          <span data-testid="summary-variable" className="font-medium text-ink">
            <Money cents={data.variable_cents} currency={currency} locale={locale} />
          </span>
        </span>
      </div>
    </section>
  )
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/features/dashboard/SummaryCard.test.tsx`
Expected: PASS, 8 tests.

- [ ] **Step 6: Write the failing burn rate test**

`src/features/dashboard/BurnRateCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BurnRateCard } from './BurnRateCard'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 1000000,
  spent_cents: 100000,
  fixed_cents: 0,
  variable_cents: 100000,
  save_percent: 60,
  remaining_cents: 900000,
  save_cents: 540000,
  fun_cents: 360000,
  categories: [],
}

describe('BurnRateCard — current month', () => {
  const today = new Date(2026, 6, 10)

  it('shows the daily burn', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('daily-burn')).toHaveTextContent('$100.00')
  })

  it('spreads the fun bucket over the days left', () => {
    render(<BurnRateCard data={data} today={today} />)
    // fun 3600.00 over 21 remaining days
    expect(screen.getByTestId('safe-per-day')).toHaveTextContent('$171.42')
  })

  it('shows the projected month total', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('projected')).toHaveTextContent('$3,100.00')
  })

  it('shows days remaining', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.getByTestId('days-remaining')).toHaveTextContent('21')
  })

  it('warns when the projection runs past the salary', () => {
    render(
      <BurnRateCard
        data={{ ...data, spent_cents: 400000, remaining_cents: 600000, save_cents: 360000, fun_cents: 240000 }}
        today={today}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('over budget')
  })

  it('does not warn when on pace', () => {
    render(<BurnRateCard data={data} today={today} />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('BurnRateCard — past month', () => {
  it('shows final figures without a safe-per-day', () => {
    render(<BurnRateCard data={{ ...data, month: '2026-06-01' }} today={new Date(2026, 6, 10)} />)
    expect(screen.queryByTestId('safe-per-day')).not.toBeInTheDocument()
    expect(screen.getByTestId('daily-burn')).toBeInTheDocument()
  })
})
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `npx vitest run src/features/dashboard/BurnRateCard.test.tsx`
Expected: FAIL — cannot resolve `./BurnRateCard`.

- [ ] **Step 8: Implement the burn rate card**

`src/features/dashboard/BurnRateCard.tsx`:

```tsx
import { Money } from '@/components/Money'
import { computeBurnRate } from '@/domain/burnRate'
import type { DashboardPayload } from '@/lib/types'

export function BurnRateCard({ data, today = new Date() }: { data: DashboardPayload; today?: Date }) {
  const { currency, locale } = data

  const burn = computeBurnRate({
    month: data.month,
    today,
    salaryCents: data.salary_cents,
    spentCents: data.spent_cents,
    savePercent: data.save_percent,
  })

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Pace</h2>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Per day so far</p>
          <p data-testid="daily-burn" className="text-base font-semibold tabular-nums">
            <Money cents={burn.dailyBurnCents} currency={currency} locale={locale} />
          </p>
        </div>

        {burn.phase !== 'past' && (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted" title="Your fun money spread over the days left">
              Safe per day
            </p>
            <p
              data-testid="safe-per-day"
              className={`text-base font-semibold tabular-nums ${
                burn.safePerDayCents === 0 ? 'text-bad' : 'text-good'
              }`}
            >
              <Money cents={burn.safePerDayCents} currency={currency} locale={locale} />
            </p>
          </div>
        )}

        {burn.phase !== 'future' && (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">
              {burn.phase === 'past' ? 'Month total' : 'Projected'}
            </p>
            <p
              data-testid="projected"
              className={`text-base font-semibold tabular-nums ${burn.isOverPace ? 'text-bad' : 'text-ink'}`}
            >
              <Money cents={burn.projectedTotalCents} currency={currency} locale={locale} />
            </p>
          </div>
        )}

        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Days left</p>
          <p data-testid="days-remaining" className="text-base font-semibold tabular-nums">
            {burn.daysRemaining}
          </p>
        </div>
      </div>

      {burn.isOverPace && (
        <p role="status" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-bad">
          At this pace you finish the month over budget by{' '}
          <Money
            cents={burn.projectedTotalCents - data.salary_cents}
            currency={currency}
            locale={locale}
            className="font-medium"
          />
          , leaving nothing to save.
        </p>
      )}
    </section>
  )
}
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `npx vitest run src/features/dashboard/BurnRateCard.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 10: Write the failing budget bars test**

`src/features/dashboard/BudgetBars.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BudgetBars } from './BudgetBars'
import type { DashboardPayload } from '@/lib/types'

const data: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 500000,
  spent_cents: 100000,
  fixed_cents: 0,
  variable_cents: 100000,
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
}

describe('BudgetBars', () => {
  it('renders one bar per budgeted category', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getAllByRole('progressbar')).toHaveLength(3)
  })

  it('lists unbudgeted categories separately', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByTestId('unbudgeted')).toHaveTextContent('Health')
  })

  it('marks a category under 80 percent as ok', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Groceries budget usage')).toHaveAttribute('data-level', 'ok')
  })

  it('marks a category at 90 percent as warning', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Dining budget usage')).toHaveAttribute('data-level', 'warning')
  })

  it('marks a category over budget as over', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Rent budget usage')).toHaveAttribute('data-level', 'over')
  })

  it('caps the rendered bar width at 100 percent', () => {
    render(<BudgetBars data={data} />)
    expect(screen.getByLabelText('Rent budget usage')).toHaveAttribute('aria-valuenow', '125')
  })

  it('renders nothing when no category has a budget', () => {
    const { container } = render(
      <BudgetBars data={{ ...data, categories: [data.categories[3]] }} />,
    )
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
    expect(container).toHaveTextContent('No budgets set')
  })
})
```

- [ ] **Step 11: Run the test to verify it fails**

Run: `npx vitest run src/features/dashboard/BudgetBars.test.tsx`
Expected: FAIL — cannot resolve `./BudgetBars`.

- [ ] **Step 12: Implement the budget bars**

`src/features/dashboard/BudgetBars.tsx`:

```tsx
import { Money } from '@/components/Money'
import { budgetLevel, budgetPercent } from '@/domain/budgetStatus'
import type { DashboardPayload } from '@/lib/types'

const BAR_COLOR = {
  ok: 'bg-good',
  warning: 'bg-warn',
  over: 'bg-bad',
  none: 'bg-slate-300',
} as const

export function BudgetBars({ data }: { data: DashboardPayload }) {
  const { currency, locale } = data
  const budgeted = data.categories.filter((c) => c.budget_cents && c.budget_cents > 0)
  const unbudgeted = data.categories.filter((c) => !c.budget_cents || c.budget_cents <= 0)

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">Budgets</h2>

      {budgeted.length === 0 ? (
        <p className="text-sm text-muted">No budgets set for this month.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {budgeted.map((category) => {
            const level = budgetLevel(category.spent_cents, category.budget_cents)
            const pct = Math.round(budgetPercent(category.spent_cents, category.budget_cents))

            return (
              <li key={category.category_id} className="flex flex-col gap-1">
                <div className="flex justify-between text-sm">
                  <span>{category.name}</span>
                  <span className="tabular-nums text-muted">
                    <Money cents={category.spent_cents} currency={currency} locale={locale} />
                    {' / '}
                    <Money cents={category.budget_cents ?? 0} currency={currency} locale={locale} />
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${category.name} budget usage`}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  data-level={level}
                  className="h-2 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className={`h-full rounded-full ${BAR_COLOR[level]}`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {unbudgeted.length > 0 && (
        <p data-testid="unbudgeted" className="border-t border-slate-100 pt-3 text-xs text-muted">
          No budget: {unbudgeted.map((c) => c.name).join(', ')}
        </p>
      )}
    </section>
  )
}
```

- [ ] **Step 13: Run the test to verify it passes**

Run: `npx vitest run src/features/dashboard/BudgetBars.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 14: Implement the category donut**

Recharts renders through a `ResponsiveContainer` that measures zero in jsdom, so this component is verified in the browser rather than by unit test. Its data shaping is trivial; the numbers it displays are already covered by the dashboard RPC tests.

`src/features/dashboard/CategoryDonut.tsx`:

```tsx
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts'
import { formatMoney, percentOf } from '@/lib/money'
import type { DashboardPayload } from '@/lib/types'

export function CategoryDonut({ data }: { data: DashboardPayload }) {
  const slices = data.categories.filter((c) => c.spent_cents > 0)

  if (slices.length === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold">By category</h2>
        <p className="mt-2 text-sm text-muted">No spending recorded this month yet.</p>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">By category</h2>

      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="spent_cents"
              nameKey="name"
              innerRadius="58%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="none"
            >
              {slices.map((slice) => (
                <Cell key={slice.category_id} fill={slice.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number, name: string) => [
                formatMoney(value, data.currency, data.locale),
                name,
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* Also a table so the breakdown is readable by screen readers and without color. */}
      <table className="w-full text-sm">
        <caption className="sr-only">Spending by category</caption>
        <tbody>
          {slices.map((slice) => (
            <tr key={slice.category_id} className="border-t border-slate-100">
              <td className="py-1.5">
                <span
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                {slice.name}
              </td>
              <td className="py-1.5 text-right tabular-nums text-muted">
                {percentOf(slice.spent_cents, data.spent_cents).toFixed(0)}%
              </td>
              <td className="py-1.5 text-right tabular-nums font-medium">
                {formatMoney(slice.spent_cents, data.currency, data.locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
```

- [ ] **Step 15: Write the failing dashboard page test**

`src/features/dashboard/DashboardPage.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DashboardPage } from './DashboardPage'
import type { DashboardPayload } from '@/lib/types'

const empty: DashboardPayload = {
  month: '2026-07-01',
  currency: 'USD',
  locale: 'en-US',
  salary_cents: 0,
  spent_cents: 0,
  fixed_cents: 0,
  variable_cents: 0,
  save_percent: 60,
  remaining_cents: 0,
  save_cents: 0,
  fun_cents: 0,
  categories: [],
}

const populated: DashboardPayload = {
  ...empty,
  salary_cents: 500000,
  spent_cents: 120000,
  fixed_cents: 80000,
  variable_cents: 40000,
  remaining_cents: 380000,
  save_cents: 228000,
  fun_cents: 152000,
  categories: [
    { category_id: 'c1', name: 'Groceries', color: '#12a150', spent_cents: 40000, budget_cents: 50000 },
  ],
}

const state = { data: empty as DashboardPayload | undefined, isLoading: false, error: null as unknown }

vi.mock('./useMonthDashboard', () => ({
  useMonthDashboard: () => state,
}))

vi.mock('@/features/savings/useSavingsBalance', () => ({
  useSavingsBalance: () => ({
    data: {
      month: '2026-07-01',
      accrued_cents: 228000,
      manual_cents: 50000,
      total_cents: 278000,
      current_month_cents: 228000,
    },
    isLoading: false,
    error: null,
  }),
}))

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/?month=2026-07-01']}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DashboardPage', () => {
  it('prompts to set a salary when the month is empty', () => {
    state.data = empty
    state.isLoading = false
    state.error = null
    renderPage()
    expect(screen.getByText('Set your salary')).toBeInTheDocument()
  })

  it('links the empty state to settings', () => {
    state.data = empty
    renderPage()
    expect(screen.getByRole('link', { name: /Go to settings/ })).toHaveAttribute(
      'href',
      '/settings?month=2026-07-01',
    )
  })

  it('renders the summary once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByTestId('summary-salary')).toHaveTextContent('$5,000.00')
  })

  it('renders the budget bars once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByLabelText('Groceries budget usage')).toBeInTheDocument()
  })

  it('renders the savings balance once there is data', () => {
    state.data = populated
    renderPage()
    expect(screen.getByTestId('dash-balance-total')).toHaveTextContent('$2,780.00')
  })

  it('shows a loading state', () => {
    state.data = undefined
    state.isLoading = true
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
  })

  it('shows an error state', () => {
    state.data = undefined
    state.isLoading = false
    state.error = new Error('boom')
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the dashboard')
  })
})
```

- [ ] **Step 16: Run the test to verify it fails**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: FAIL — cannot resolve `./DashboardPage`.

- [ ] **Step 17: Implement the savings balance card**

`src/features/dashboard/SavingsBalanceCard.tsx`:

```tsx
import { Link } from 'react-router-dom'
import { Money } from '@/components/Money'
import { monthLabel, type MonthKey } from '@/lib/dates'
import { useSavingsBalance } from '@/features/savings/useSavingsBalance'

type Props = {
  month: MonthKey
  currency: string
  locale: string
}

export function SavingsBalanceCard({ month, currency, locale }: Props) {
  const { data: balance, isLoading } = useSavingsBalance(month)

  if (isLoading || !balance) return null

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Savings balance</h2>
        <Link to={`/savings?month=${month}`} className="text-xs text-accent">
          Manage
        </Link>
      </div>

      <p data-testid="dash-balance-total" className="text-2xl font-semibold tabular-nums text-good">
        <Money cents={balance.total_cents} currency={currency} locale={locale} />
      </p>

      <div className="flex gap-6 text-xs text-muted">
        <span>
          Accrued{' '}
          <span className="font-medium text-ink">
            <Money cents={balance.accrued_cents} currency={currency} locale={locale} />
          </span>
        </span>
        <span>
          Manual{' '}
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
          from {monthLabel(month, locale)} — still moving as you spend.
        </p>
      )}
    </section>
  )
}
```

- [ ] **Step 18: Implement the dashboard page**

`src/features/dashboard/DashboardPage.tsx`:

```tsx
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useMonthDashboard } from './useMonthDashboard'
import { SummaryCard } from './SummaryCard'
import { BurnRateCard } from './BurnRateCard'
import { CategoryDonut } from './CategoryDonut'
import { BudgetBars } from './BudgetBars'
import { SavingsBalanceCard } from './SavingsBalanceCard'

export function DashboardPage() {
  const { month } = useMonthParam()
  const { data, isLoading, error } = useMonthDashboard(month)

  if (isLoading) return <p role="status" className="text-muted">Loading…</p>
  if (error || !data) {
    return <p role="alert" className="text-bad">Could not load the dashboard.</p>
  }

  if (data.salary_cents === 0 && data.spent_cents === 0) {
    return (
      <EmptyState
        title="Set your salary"
        description="Add this month's salary and your first expense to see the breakdown."
        action={
          <Link
            to={`/settings?month=${month}`}
            className="rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white"
          >
            Go to settings
          </Link>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <SummaryCard data={data} />
      <BurnRateCard data={data} />
      <SavingsBalanceCard month={month} currency={data.currency} locale={data.locale} />
      <CategoryDonut data={data} />
      <BudgetBars data={data} />
    </div>
  )
}
```

- [ ] **Step 19: Run the test to verify it passes**

Run: `npx vitest run src/features/dashboard/DashboardPage.test.tsx`
Expected: PASS, 7 tests.

- [ ] **Step 20: Wire the route and verify end to end**

Replace the dashboard stub in `src/App.tsx` with `<Route path="/" element={<DashboardPage />} />` and import it.

Run: `npm run dev`

Walk through:
1. A brand-new account on the current month shows "Set your salary".
2. Set the salary to 5000, leaving the default 60% save.
3. Add a recurring rule: Rent, 800, category Rent, day 1.
4. Return to the dashboard — rent appears in the totals and under Fixed. Remaining reads 4200.00,
   Monthly Saving 2520.00, Monthly Fun 1680.00, and the split bar is 60/40.
5. Reload the page twice, then open `/expenses`: exactly **one** rent expense. This is the idempotency check.
6. Add three variable expenses across two categories. Watch both buckets shrink — this is the
   self-correcting behaviour, not a bug.
7. Set a Groceries budget below what you spent — its bar turns red and reads over 100%.
8. Check the donut percentages sum to 100 and the table matches.
9. Confirm the savings balance card matches `/savings`, and that "Safe per day" equals Monthly Fun
   divided by the days left in the month.
10. Switch to next month: empty state returns, and rent materializes there once you view it.

- [ ] **Step 21: Run the full suite and commit**

```bash
npm run test
npm run test:db
git add -A
git commit -m "feat: add dashboard with summary split, pace, donut, budget bars, and savings balance"
```

---

## Task 14: PWA

**Files:**
- Modify: `vite.config.ts`, `index.html`
- Create: `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`, `public/apple-touch-icon.png`, `src/components/UpdatePrompt.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `vite-plugin-pwa`
- Produces: an installable app with a precached shell, a `NetworkFirst` runtime cache for Supabase REST/RPC GETs, and an in-app update prompt

- [ ] **Step 1: Generate the icons**

Create a 512×512 source icon (a solid `#3b6ef6` rounded square with a white currency glyph is fine) and produce the sizes:

```bash
mkdir -p public
# If you have ImageMagick; otherwise export the sizes from any design tool.
magick icon-source.png -resize 192x192 public/icon-192.png
magick icon-source.png -resize 512x512 public/icon-512.png
magick icon-source.png -resize 512x512 public/icon-maskable-512.png
magick icon-source.png -resize 180x180 public/apple-touch-icon.png
```

The maskable icon needs roughly 10% padding inside the safe zone so Android's shape mask does not clip it.

- [ ] **Step 2: Configure vite-plugin-pwa**

Add to `vite.config.ts`:

```ts
import { VitePWA } from 'vite-plugin-pwa'
```

and add to `plugins`, after `react()`:

```ts
VitePWA({
  registerType: 'prompt',
  includeAssets: ['apple-touch-icon.png'],
  manifest: {
    name: 'ExpensesManager',
    short_name: 'Expenses',
    description: 'Track your monthly salary, expenses, and budgets.',
    theme_color: '#3b6ef6',
    background_color: '#f8fafc',
    display: 'standalone',
    orientation: 'portrait',
    start_url: '/',
    scope: '/',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
    navigateFallback: '/index.html',
    // Never precache the auth callback; it must always hit the network.
    navigateFallbackDenylist: [/^\/auth/],
    runtimeCaching: [
      {
        // Read-only Supabase traffic: serve from network, fall back to the last
        // response when offline. Writes are POST/PATCH/DELETE and are never cached.
        urlPattern: ({ url, request }) =>
          request.method === 'GET' && /\/rest\/v1\//.test(url.pathname),
        handler: 'NetworkFirst',
        options: {
          cacheName: 'supabase-data',
          networkTimeoutSeconds: 5,
          expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 },
          cacheableResponse: { statuses: [200] },
        },
      },
    ],
  },
})
```

`registerType: 'prompt'` rather than `autoUpdate`: a silent swap mid-edit would discard an open form.

- [ ] **Step 3: Add the theme color and description to the document head**

In `index.html`, inside `<head>`:

```html
<meta name="theme-color" content="#3b6ef6" />
<meta name="description" content="Track your monthly salary, expenses, and budgets." />
<meta name="apple-mobile-web-app-capable" content="yes" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
```

and set `<title>ExpensesManager</title>`.

- [ ] **Step 4: Add the update prompt**

`src/components/UpdatePrompt.tsx`:

```tsx
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from './Button'

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()

  if (!needRefresh) return null

  return (
    <div className="fixed inset-x-4 bottom-20 z-50 flex items-center gap-3 rounded-xl bg-ink px-4 py-3 text-white shadow-lg sm:left-auto sm:right-4 sm:w-80">
      <p className="flex-1 text-sm">A new version is available.</p>
      <Button onClick={() => updateServiceWorker(true)}>Reload</Button>
      <button
        type="button"
        aria-label="Dismiss update"
        onClick={() => setNeedRefresh(false)}
        className="text-white/60"
      >
        ✕
      </button>
    </div>
  )
}
```

Add `"vite-plugin-pwa/client"` to the `types` array in `tsconfig.json` so `virtual:pwa-register/react` resolves.

Render `<UpdatePrompt />` inside the authenticated layout in `src/App.tsx`, just after `<AppShell>`'s `<Outlet />`:

```tsx
<AppShell>
  <Outlet />
  <UpdatePrompt />
</AppShell>
```

- [ ] **Step 5: Guard writes while offline**

In `src/components/Button.tsx`, nothing changes — instead disable submission at the source. In `src/components/Sheet.tsx`, add an offline notice above the children:

```tsx
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
```

and inside the dialog, above `{children}`:

```tsx
{!useOnlineStatus() && (
  <p role="status" className="mb-3 rounded-lg bg-warn/15 px-3 py-2 text-sm text-warn">
    You are offline. Saving will fail until the connection returns.
  </p>
)}
```

Hooks cannot be called conditionally, so lift it: `const online = useOnlineStatus()` at the top of `Sheet`, then render `{!online && (…)}`.

- [ ] **Step 6: Verify the production build**

```bash
npm run build
npm run preview
```

Open the preview URL and check:
- DevTools → Application → Manifest lists the name, theme color, and all three icons with no errors.
- Application → Service Workers shows an activated worker.
- Lighthouse → the "Installable" audit passes.
- Sign in, load the dashboard, then check "Offline" in the Network tab and reload: the shell renders and the last-loaded month's data still appears.
- Still offline, try adding an expense: the offline banner shows and the save fails with a visible error rather than silently.

- [ ] **Step 7: Verify installation on a phone**

Serve the preview build over the network (`npm run preview -- --host`) and open it on a phone on the same Wi-Fi. Install to the home screen. Confirm it launches without browser chrome and shows the icon.

Note: iOS requires HTTPS for service workers except on `localhost`. For a real device test, either deploy first (Task 15) or use a tunnel such as `npx localtunnel --port 4173`.

- [ ] **Step 8: Run the full suite and commit**

```bash
npm run test
git add -A
git commit -m "feat: make the app an installable PWA with offline shell"
```

---

## Task 15: Accessibility pass and deploy

**Files:**
- Modify: `src/components/AppShell.tsx`, `src/features/dashboard/CategoryDonut.tsx` (if the audit finds gaps)
- Create: `vercel.json`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: everything built so far
- Produces: a deployed, publicly reachable app and CI that runs the test suite on every push

- [ ] **Step 1: Run an accessibility audit**

```bash
npm run build && npm run preview
```

In Lighthouse, run the Accessibility audit on the dashboard, expenses, and settings pages. Fix anything it reports. Known things to verify by hand:

- Every icon-only button has an `aria-label` (the month switcher arrows, the sheet close button, color swatches).
- The donut has the parallel `<table>` so it is not color-only — confirm a screen reader announces it.
- Focus is visible on every interactive element. Add `focus-visible:ring-2 focus-visible:ring-accent` to `Button` if the default is invisible against a dark fill.
- Color contrast: `text-muted` (`#6b7280`) on white is 4.8:1 — passes for body text. `text-warn` (`#d98b0b`) on `bg-warn/15` is borderline; darken to `#b45309` if Lighthouse flags it.

- [ ] **Step 2: Check the layout at narrow and wide widths**

At 360px: bottom tabs do not overlap content (the shell reserves `pb-20`), the summary grid is two columns, no horizontal scrolling anywhere, and the sheet fills the bottom of the screen.

At 1280px: the sidebar shows, content is capped at `max-w-3xl` and centered, and the summary grid is four columns.

- [ ] **Step 3: Add CI**

`.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npx tsc --noEmit
      - run: npm run test
      - run: npm run build
```

The database tests need a running Supabase instance, so they stay local rather than in CI.

- [ ] **Step 4: Create the hosted Supabase project**

Create a project at supabase.com, then link and push the migrations:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Verify in the dashboard that all eight tables exist with RLS enabled, and that both functions are present.

Under Authentication → Providers, confirm email is enabled. Decide whether to require email confirmation — for a personal app, turning it off makes signup a single step.

- [ ] **Step 5: Deploy**

`vercel.json` (SPA routing — every path must serve `index.html`):

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

```bash
npx vercel --prod
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project's environment variables (the hosted project's values, not the local ones), then redeploy so the build picks them up.

- [ ] **Step 6: Verify the deployment**

On the live URL:
1. Sign up with a real address — the eight starter categories appear.
2. Set a salary, add a recurring rule and a few expenses, set a budget.
3. Confirm the save/fun split shows on the dashboard, add a manual savings entry, and confirm the
   balance moves by exactly that amount.
4. Reload twice and confirm the recurring expense is still there exactly once.
5. Install to a phone home screen over HTTPS and confirm it launches standalone.
6. Turn on airplane mode and confirm the shell plus last-loaded data render.
7. Sign in from a second device and confirm the same data appears — this is what the cloud backend was for.

- [ ] **Step 7: Update the README and commit**

Add the live URL and a "Deploying" section describing the `supabase db push` plus `vercel --prod` flow.

```bash
git add -A
git commit -m "chore: add CI, deployment config, and accessibility fixes"
```

---

## Deferred

Not built, and deliberately so. The schema supports each without migration:

- **Trend chart** — income vs expenses over 6–12 months with a savings-rate line. Needs a `month_trend(p_from, p_to)` RPC.
- **Insights** — "Groceries up 32% vs your 3-month average", "Fixed costs are 61% of salary".
- **Household sharing** — an invite flow writing to `household_members`. RLS already handles multi-member households.
- **Multiple income sources** — replace `monthly_salaries` with an `incomes` table; the dashboard RPC sums instead of selecting one row.
- **Per-month save percentage** — `save_percent` currently applies to every month, so changing it re-scores history. Snapshotting it per month would fix that; nobody has asked for it.
- **Savings goals** — a target balance with a projected date, on top of the running balance.
- **Offline write queue** — a local mirror plus sync. The largest of these by far.
- **Multi-currency** — per-expense currency plus FX rates converted to a base.

