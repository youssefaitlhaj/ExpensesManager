/**
 * A stand-in for Supabase that lives in the browser, used only in demo mode.
 *
 * It plugs in as the Supabase client's `fetch`, so every hook in the app runs
 * unchanged: it answers the PostgREST calls the app makes (filters, order,
 * embeds, single, upsert), the RPCs, and the few auth calls a stored session
 * needs. The RPCs and triggers mirror the SQL in supabase/migrations -- if a
 * migration changes what one of them returns, change it here too.
 *
 * Data is stored in localStorage, so a visitor's edits survive a reload.
 */
import { addMonths, currentMonthKey, daysInMonth, monthOf, todayISO, type MonthKey } from '@/lib/dates'

export type Row = Record<string, any>
export type Db = Record<string, Row[]>

const DB_KEY = 'expenger-demo-db'
export const DEMO_AUTH_KEY = 'expenger-demo-auth'
export const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001'
export const DEMO_HOUSEHOLD_ID = '00000000-0000-4000-8000-0000000000aa'

let db: Db = {}

export const save = () => localStorage.setItem(DB_KEY, JSON.stringify(db))

// ---------------------------------------------------------------------------
// Dates (ISO strings; UTC arithmetic so a DST change never shifts a day)
// ---------------------------------------------------------------------------

const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
export const addDays = (d: string, n: number) => new Date(utc(d) + n * 86_400_000).toISOString().slice(0, 10)
const clampedDay = (month: MonthKey, day: number) =>
  `${month.slice(0, 8)}${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

const DEFAULTS: Record<string, Row> = {
  categories: { color: '#3b6ef6', icon: null, archived_at: null, is_fun: false },
  expenses: { label: null, note: null, recurring_rule_id: null, created_by: DEMO_USER_ID },
  recurring_rules: {
    end_month: null, is_active: true, is_loan: false, repeat_unit: 'month', repeat_every: 1,
    start_date: null, bank: null,
  },
  projects: { target_cents: null, currency: null, note: null },
  project_expenses: { note: null },
  savings_entries: { note: null },
  debts: { note: null },
}

export function newRow(table: string, values: Row): Row {
  const row: Row = {
    id: crypto.randomUUID(),
    household_id: DEMO_HOUSEHOLD_ID,
    created_at: new Date().toISOString(),
    ...DEFAULTS[table],
    ...(table === 'projects' ? { started_on: todayISO() } : {}),
    ...values,
  }
  if (table === 'recurring_rules') deriveSchedule(row)
  return row
}

/** recurring_rules_derive_schedule: start_date is the truth, the old columns mirror it. */
function deriveSchedule(row: Row, old?: Row) {
  if (
    !row.start_date ||
    (old && row.start_date === old.start_date &&
      (row.start_month !== old.start_month || row.day_of_month !== old.day_of_month))
  ) {
    row.start_date = clampedDay(row.start_month, row.day_of_month)
  }
  row.start_month = monthOf(row.start_date)
  row.day_of_month = Number(row.start_date.slice(8, 10))
}

// ---------------------------------------------------------------------------
// Recurring rules (recurring_occurrences, ensure_recurring_materialized,
// the tombstone and sync triggers)
// ---------------------------------------------------------------------------

const isMonthly = (rule: Row) => rule.repeat_unit === 'month' || rule.repeat_unit === 'year'

function occurrences(rule: Row, month: MonthKey): string[] {
  const start: string = rule.start_date
  if (isMonthly(rule)) {
    const step = rule.repeat_every * (rule.repeat_unit === 'year' ? 12 : 1)
    const away = (+month.slice(0, 4) - +start.slice(0, 4)) * 12 + (+month.slice(5, 7) - +start.slice(5, 7))
    return away >= 0 && away % step === 0 ? [clampedDay(month, +start.slice(8, 10))] : []
  }
  const step = rule.repeat_every * (rule.repeat_unit === 'week' ? 7 : 1)
  const end = addMonths(month, 1)
  const first = Math.max(0, Math.ceil((utc(month) - utc(start)) / 86_400_000 / step))
  const out: string[] = []
  for (let d = addDays(start, first * step); d < end; d = addDays(d, step)) out.push(d)
  return out
}

export function materialize(month: MonthKey): number {
  let inserted = 0
  for (const rule of db.recurring_rules) {
    if (!rule.is_active || (rule.end_month && rule.end_month < month)) continue
    for (const day of occurrences(rule, month)) {
      const dismissed = db.recurring_dismissals.some(
        (d) => d.recurring_rule_id === rule.id && (d.occurred_on === day || (isMonthly(rule) && d.month === month)),
      )
      const exists = db.expenses.some(
        (e) => e.recurring_rule_id === rule.id &&
          (e.occurred_on === day || (isMonthly(rule) && monthOf(e.occurred_on) === month)),
      )
      if (dismissed || exists) continue
      db.expenses.push(newRow('expenses', {
        category_id: rule.category_id, amount_cents: rule.amount_cents, occurred_on: day,
        label: rule.label, recurring_rule_id: rule.id,
      }))
      inserted++
    }
  }
  return inserted
}

function dismiss(expense: Row) {
  if (!expense.recurring_rule_id) return
  const taken = db.recurring_dismissals.some(
    (d) => d.recurring_rule_id === expense.recurring_rule_id && d.occurred_on === expense.occurred_on,
  )
  if (!taken) {
    db.recurring_dismissals.push({
      recurring_rule_id: expense.recurring_rule_id, occurred_on: expense.occurred_on,
      month: monthOf(expense.occurred_on),
    })
  }
}

/** sync_recurring_rule_expenses: a rule edit rewrites its charges from this month on. */
function syncRule(rule: Row, old: Row) {
  const cut = currentMonthKey()
  const future = (e: Row) => e.recurring_rule_id === rule.id && e.occurred_on >= cut
  if (rule.repeat_unit !== old.repeat_unit || rule.repeat_every !== old.repeat_every || rule.start_date !== old.start_date) {
    const months = new Set(db.expenses.filter(future).map((e) => monthOf(e.occurred_on)))
    db.expenses = db.expenses.filter((e) => !future(e))
    months.forEach(materialize)
    return
  }
  for (const e of db.expenses.filter(future)) {
    Object.assign(e, { category_id: rule.category_id, amount_cents: rule.amount_cents, label: rule.label })
  }
}

function afterUpdate(table: string, row: Row, old: Row) {
  if (table === 'recurring_rules') syncRule(row, old)
  if (table === 'expenses' && row.occurred_on !== old.occurred_on) dismiss(old)
}

/** Foreign keys: on delete cascade / set null, and the delete tombstone. */
function afterDelete(table: string, row: Row) {
  if (table === 'expenses') dismiss(row)
  if (table === 'recurring_rules') {
    for (const e of db.expenses) if (e.recurring_rule_id === row.id) e.recurring_rule_id = null
    db.recurring_dismissals = db.recurring_dismissals.filter((d) => d.recurring_rule_id !== row.id)
  }
  if (table === 'debts') db.debt_repayments = db.debt_repayments.filter((r) => r.debt_id !== row.id)
  if (table === 'projects') db.project_expenses = db.project_expenses.filter((e) => e.project_id !== row.id)
  if (table === 'categories') db.budgets = db.budgets.filter((b) => b.category_id !== row.id)
}

// ---------------------------------------------------------------------------
// RPCs
// ---------------------------------------------------------------------------

const sum = (rows: Row[]) => rows.reduce((total, r) => total + Number(r.amount_cents), 0)

function settings(): Row {
  return db.household_settings[0]
}

function splitRemaining(remaining: number, savePercent: number) {
  if (remaining <= 0) return { save_cents: 0, fun_cents: 0 }
  const save = Math.round((remaining * savePercent) / 100)
  return { save_cents: save, fun_cents: remaining - save }
}

function effectiveSalary(month: MonthKey) {
  const explicit = db.monthly_salaries.find((s) => s.month === month)
  if (explicit) return { amount_cents: explicit.amount_cents, is_inherited: false, source_month: null }
  if (settings().salary_recurring) {
    const earlier = db.monthly_salaries.filter((s) => s.month < month).sort((a, b) => (a.month < b.month ? 1 : -1))[0]
    if (earlier) return { amount_cents: earlier.amount_cents, is_inherited: true, source_month: earlier.month }
  }
  return { amount_cents: 0, is_inherited: false, source_month: null }
}

/** Expenses in a month, joined to their category (an inner join, as in SQL). */
function monthExpenses(month: MonthKey) {
  const end = addMonths(month, 1)
  const categories = new Map(db.categories.map((c) => [c.id, c]))
  return db.expenses
    .filter((e) => e.occurred_on >= month && e.occurred_on < end && categories.has(e.category_id))
    .map((e): Row => ({ ...e, is_fun: Boolean(categories.get(e.category_id)!.is_fun) }))
}

const bySpend = (a: Row, b: Row) => b.spent_cents - a.spent_cents || String(a.name).localeCompare(b.name)

function monthDashboard(month: MonthKey) {
  const s = settings()
  const salary = effectiveSalary(month).amount_cents
  const expenses = monthExpenses(month)
  const essential = expenses.filter((e) => !e.is_fun)
  const live = db.categories.filter((c) => !c.archived_at)

  const essentialTotals = live.filter((c) => !c.is_fun).map((c) => ({
    category_id: c.id, name: c.name, color: c.color,
    spent_cents: sum(essential.filter((e) => e.category_id === c.id)),
    budget_cents: db.budgets.find((b) => b.category_id === c.id && b.month === month)?.amount_cents ?? null,
  }))
  const projected = essentialTotals.reduce((t, c) => t + Math.max(c.budget_cents ?? 0, c.spent_cents), 0)
  const remaining = salary - projected
  const split = splitRemaining(remaining, s.save_percent)

  return {
    month,
    currency: s.currency,
    locale: s.locale,
    salary_cents: salary,
    spent_cents: sum(essential),
    fixed_cents: sum(essential.filter((e) => e.recurring_rule_id)),
    variable_cents: sum(essential.filter((e) => !e.recurring_rule_id)),
    fun_spent_cents: sum(expenses.filter((e) => e.is_fun)),
    save_percent: s.save_percent,
    remaining_cents: remaining,
    save_cents: split.save_cents,
    fun_cents: split.fun_cents,
    fun_budget_cents: db.fun_budgets.find((b) => b.month === month)?.amount_cents ?? null,
    categories: essentialTotals.filter((c) => c.spent_cents > 0 || c.budget_cents !== null).sort(bySpend),
    fun_categories: live
      .filter((c) => c.is_fun)
      .map((c) => ({
        category_id: c.id, name: c.name, color: c.color,
        spent_cents: sum(expenses.filter((e) => e.category_id === c.id)), budget_cents: null,
      }))
      .filter((c) => c.spent_cents > 0)
      .sort(bySpend),
  }
}

function savingsBalance(month: MonthKey) {
  const pct = settings().save_percent
  const months = db.monthly_salaries
    .filter((s) => s.month <= month)
    .map((s) => ({
      month: s.month,
      save: splitRemaining(s.amount_cents - sum(monthExpenses(s.month).filter((e) => !e.is_fun)), pct).save_cents,
    }))
  const accrued = months.reduce((t, m) => t + m.save, 0)
  const manual = sum(db.savings_entries.filter((e) => e.occurred_on < addMonths(month, 1)))
  return {
    month,
    accrued_cents: accrued,
    manual_cents: manual,
    total_cents: accrued + manual,
    current_month_cents: months.find((m) => m.month === month)?.save ?? 0,
    avg_monthly_save_cents: Math.floor(accrued / Math.max(months.length, 1)),
  }
}

function rpc(name: string, args: Row): unknown {
  const month = args.p_month ? monthOf(args.p_month) : ''
  switch (name) {
    case 'month_dashboard': return monthDashboard(month)
    case 'savings_balance': return savingsBalance(month)
    case 'effective_salary_for_month': return effectiveSalary(month)
    case 'ensure_recurring_materialized': return materialize(month)
    default: throw new Error('This is not available in the demo.')
  }
}

// ---------------------------------------------------------------------------
// PostgREST
// ---------------------------------------------------------------------------

/** The relation an embed like `categories(...)` follows: row.category_id, or child.debt_id. */
const SINGULAR: Record<string, string> = {
  categories: 'category', debts: 'debt', projects: 'project', recurring_rules: 'recurring_rule',
  expenses: 'expense', debt_repayments: 'debt_repayment', project_expenses: 'project_expense',
}

function splitTop(list: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of list) {
    if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue }
    if (ch === '(') depth++
    if (ch === ')') depth--
    current += ch
  }
  return [...parts, current].map((p) => p.trim()).filter(Boolean)
}

function project(table: string, row: Row, select: string): Row {
  const out: Row = {}
  for (const item of splitTop(select)) {
    const embed = item.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/)
    if (embed) {
      const [, alias, rel, inner] = embed
      const fk = `${SINGULAR[rel]}_id`
      if (fk in row) {
        const parent = db[rel].find((r) => r.id === row[fk])
        out[alias ?? rel] = parent ? project(rel, parent, inner) : null
      } else {
        out[alias ?? rel] = db[rel].filter((r) => r[`${SINGULAR[table]}_id`] === row.id).map((r) => project(rel, r, inner))
      }
    } else if (item === '*') {
      Object.assign(out, row)
    } else {
      out[item] = row[item]
    }
  }
  return out
}

function matches(value: unknown, expr: string): boolean {
  const dot = expr.indexOf('.')
  const op = expr.slice(0, dot)
  const arg = expr.slice(dot + 1)
  const cmp = () => (typeof value === 'number' ? value - Number(arg) : String(value).localeCompare(arg, 'en'))
  switch (op) {
    case 'eq': return String(value) === arg
    case 'neq': return String(value) !== arg
    case 'is': return arg === 'null' ? value == null : String(value) === arg
    case 'in': return arg.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, '')).includes(String(value))
    case 'gt': return value != null && cmp() > 0
    case 'gte': return value != null && cmp() >= 0
    case 'lt': return value != null && cmp() < 0
    case 'lte': return value != null && cmp() <= 0
    default: throw new Error(`Filter "${op}" is not supported in the demo.`)
  }
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

function rest(table: string, method: string, params: URLSearchParams, headers: Headers, payload: any): Response {
  const rows = db[table]
  if (!rows) return json({ message: `Unknown table ${table}` }, 404)
  const filters = [...params].filter(([key]) => !RESERVED.has(key))
  const hit = (row: Row) => filters.every(([col, expr]) => matches(row[col], expr))
  const prefer = headers.get('Prefer') ?? ''
  const select = params.get('select') ?? '*'

  const reply = (result: Row[], status: number) => {
    if (method !== 'GET' && !prefer.includes('return=representation')) return new Response(null, { status })
    const shaped = result.map((r) => project(table, r, select))
    if ((headers.get('Accept') ?? '').includes('vnd.pgrst.object')) {
      if (shaped.length !== 1) {
        return json({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null }, 406)
      }
      return json(shaped[0], status)
    }
    return json(shaped, status)
  }

  if (method === 'GET') {
    let result = rows.filter(hit)
    const order = params.get('order')
    if (order) {
      const keys = order.split(',').map((o) => { const [col, dir] = o.split('.'); return { col, desc: dir === 'desc' } })
      result = [...result].sort((a, b) => {
        for (const { col, desc } of keys) {
          const x = a[col], y = b[col]
          const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))
          if (c) return desc ? -c : c
        }
        return 0
      })
    }
    const limit = params.get('limit')
    if (limit) result = result.slice(0, Number(limit))
    return reply(result, 200)
  }

  if (method === 'POST') {
    const conflict = (params.get('on_conflict') ?? 'id').split(',')
    const written: Row[] = []
    for (const values of [payload].flat()) {
      const existing = prefer.includes('resolution=')
        ? rows.find((r) => conflict.every((c) => String(r[c]) === String(values[c])))
        : undefined
      if (existing) {
        if (prefer.includes('ignore-duplicates')) continue
        const old = { ...existing }
        Object.assign(existing, values)
        afterUpdate(table, existing, old)
        written.push(existing)
      } else {
        const row = newRow(table, values)
        rows.push(row)
        written.push(row)
      }
    }
    save()
    return reply(written, 201)
  }

  if (method === 'PATCH') {
    const written = rows.filter(hit)
    for (const row of written) {
      const old = { ...row }
      Object.assign(row, payload)
      if (table === 'recurring_rules') deriveSchedule(row, old)
      afterUpdate(table, row, old)
    }
    save()
    return reply(written, 200)
  }

  if (method === 'DELETE') {
    const gone = rows.filter(hit)
    db[table] = rows.filter((r) => !hit(r))
    gone.forEach((row) => afterDelete(table, row))
    save()
    return reply(gone, 200)
  }

  return json({ message: `Method ${method} is not supported in the demo.` }, 405)
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

const DEMO_USER = {
  id: DEMO_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'demo@example.com',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}

// Year 2100: the session never needs a refresh.
const EXPIRES_AT = 4_102_444_800

export function demoSession() {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: DEMO_USER_ID, role: 'authenticated', exp: EXPIRES_AT })}.demo`
  return {
    access_token: token, refresh_token: 'demo', token_type: 'bearer',
    expires_in: EXPIRES_AT - Math.floor(Date.now() / 1000), expires_at: EXPIRES_AT, user: DEMO_USER,
  }
}

function auth(path: string): Response {
  if (path.endsWith('/user')) return json(DEMO_USER)
  if (path.endsWith('/logout')) return new Response(null, { status: 204 })
  if (path.endsWith('/token')) return json(demoSession())
  return json({ code: 400, msg: 'Sign-in is not available in the demo.' }, 400)
}

// ---------------------------------------------------------------------------

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** Loads the demo household into memory; seeding fills it through the same newRow and materialize. */
export function setDb(next: Db) {
  db = next
}

export const readStoredDb = (): Db | null => {
  const stored = localStorage.getItem(DB_KEY)
  return stored ? JSON.parse(stored) : null
}

export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init)
  const url = new URL(request.url)
  const path = url.pathname
  const body = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text()
  try {
    if (path.startsWith('/auth/v1/')) return auth(path)
    if (path.startsWith('/rest/v1/rpc/')) {
      const result = rpc(path.slice('/rest/v1/rpc/'.length), body ? JSON.parse(body) : {})
      save()
      return json(result)
    }
    if (path.startsWith('/rest/v1/')) {
      return rest(path.slice('/rest/v1/'.length), request.method, url.searchParams, request.headers, body ? JSON.parse(body) : undefined)
    }
    return json({ message: 'Not found' }, 404)
  } catch (error) {
    return json({ message: error instanceof Error ? error.message : String(error) }, 400)
  }
}
