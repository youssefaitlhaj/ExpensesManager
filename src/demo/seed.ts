/**
 * The demo household: invented people, amounts and labels -- nothing here
 * comes from a real account. Dates are relative to today, so the demo always
 * shows the last six months.
 */
import { addMonths, currentMonthKey, daysInMonth, todayISO } from '@/lib/dates'
import {
  DEMO_AUTH_KEY, DEMO_HOUSEHOLD_ID, DEMO_USER_ID, addDays, demoSession, materialize, newRow, readStoredDb,
  save, setDb, type Db, type Row,
} from './backend'

const HISTORY_MONTHS = 6

/** mulberry32: a fixed sequence, so every visitor sees the same demo. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const euros = (n: number) => Math.round(n * 100)

function seed(): Db {
  const db: Db = {
    households: [{ id: DEMO_HOUSEHOLD_ID, name: 'Demo household', created_at: new Date().toISOString() }],
    household_members: [{ household_id: DEMO_HOUSEHOLD_ID, user_id: DEMO_USER_ID, role: 'owner' }],
    household_settings: [{
      household_id: DEMO_HOUSEHOLD_ID, currency: 'EUR', locale: 'en-US', save_percent: 60, salary_recurring: true,
    }],
    categories: [], monthly_salaries: [], recurring_rules: [], recurring_dismissals: [], budgets: [],
    fun_budgets: [], expenses: [], savings_entries: [], projects: [], project_expenses: [], debts: [],
    debt_repayments: [],
  }
  setDb(db)
  const add = (table: string, values: Row) => {
    const row = newRow(table, values)
    db[table].push(row)
    return row
  }

  const today = todayISO()
  const thisMonth = currentMonthKey()
  const first = addMonths(thisMonth, -(HISTORY_MONTHS - 1))
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => addMonths(first, i))
  const ago = (days: number) => addDays(today, -days)

  const category = (name: string, color: string, is_fun = false, budget?: number) => {
    const row = add('categories', { name, color, is_fun })
    if (budget) for (const month of months) add('budgets', { category_id: row.id, month, amount_cents: euros(budget) })
    return row
  }
  const housing = category('Housing', '#3b6ef6', false, 1450)
  const groceries = category('Groceries', '#22a06b', false, 600)
  const transport = category('Transport', '#f59e0b', false, 450)
  const utilities = category('Utilities', '#06b6d4', false, 190)
  const health = category('Health', '#ef4444', false, 150)
  const subscriptions = category('Subscriptions', '#8b5cf6', false, 30)
  const dining = category('Dining out', '#ec4899', true)
  const fun = category('Entertainment', '#f97316', true)
  const shopping = category('Shopping', '#a855f7', true)

  months.forEach((month, i) => {
    add('monthly_salaries', { month, amount_cents: euros(i < 3 ? 4800 : 5100) })
  })
  add('fun_budgets', { month: thisMonth, amount_cents: euros(400) })

  const rule = (label: string, cat: Row, amount: number, day: number, extra: Row = {}) =>
    add('recurring_rules', {
      label, category_id: cat.id, amount_cents: euros(amount),
      start_date: `${first.slice(0, 8)}${String(day).padStart(2, '0')}`, ...extra,
    })
  rule('Rent', housing, 1450, 1, { bank: 'Checking' })
  rule('Gym membership', health, 39, 3, { bank: 'Credit card' })
  rule('Car loan', transport, 289, 5, { is_loan: true, bank: 'Checking', end_month: addMonths(thisMonth, 18) })
  rule('Electricity & water', utilities, 95, 8, { bank: 'Checking' })
  rule('Internet', utilities, 49.99, 12, { bank: 'Checking' })
  rule('Phone plan', utilities, 25, 18, { bank: 'Credit card' })
  rule('Streaming', subscriptions, 15.49, 20, { bank: 'Credit card' })
  rule('Car insurance', transport, 420, 15, { repeat_every: 6, bank: 'Checking' })

  const next = random(42)
  const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)]
  const spending: [Row, string[], number, number, number, number][] = [
    // category, labels, min count, max count, min €, max €
    [groceries, ['Supermarket', 'Farmers market', 'Bakery', 'Corner shop'], 6, 9, 25, 120],
    [transport, ['Fuel', 'Metro card', 'Parking', 'Train ticket'], 3, 5, 15, 65],
    [health, ['Pharmacy', 'Dentist', 'Vitamins'], 0, 2, 12, 110],
    [dining, ['Pizza night', 'Sushi', 'Brunch', 'Coffee', 'Takeaway'], 3, 6, 9, 80],
    [fun, ['Cinema', 'Concert', 'Bowling', 'Books', 'Museum'], 1, 3, 12, 85],
    [shopping, ['Clothes', 'Shoes', 'Home decor', 'Headphones', 'Gifts'], 1, 3, 20, 150],
  ]
  for (const month of months) {
    const lastDay = month === thisMonth ? Number(today.slice(8, 10)) : 28
    // This month is only partly over: spend at the same pace, not a full month's worth already.
    const share = lastDay / daysInMonth(month)
    for (const [cat, labels, min, max, low, high] of spending) {
      const count = Math.round((min + Math.floor(next() * (max - min + 1))) * Math.min(1, share))
      for (let n = 0; n < count; n++) {
        add('expenses', {
          category_id: cat.id, label: pick(labels),
          amount_cents: euros(Math.round((low + next() * (high - low)) * 100) / 100),
          occurred_on: `${month.slice(0, 8)}${String(1 + Math.floor(next() * lastDay)).padStart(2, '0')}`,
        })
      }
    }
    materialize(month)
  }

  add('savings_entries', { occurred_on: addMonths(thisMonth, -4).replace(/01$/, '14'), amount_cents: euros(250), note: 'Birthday gift' })
  add('savings_entries', { occurred_on: addMonths(thisMonth, -2).replace(/01$/, '20'), amount_cents: euros(800), note: 'Year-end bonus' })
  add('savings_entries', { occurred_on: addMonths(thisMonth, -1).replace(/01$/, '09'), amount_cents: euros(-180), note: 'Vet bill' })

  const trip = add('projects', {
    name: 'Summer trip', target_cents: euros(2500), started_on: ago(70),
    note: 'Flights, a week of hotels and a few day trips.',
  })
  add('project_expenses', { project_id: trip.id, label: 'Flights', amount_cents: euros(640), occurred_on: ago(64) })
  add('project_expenses', { project_id: trip.id, label: 'Hotel deposit', amount_cents: euros(300), occurred_on: ago(40) })
  add('project_expenses', { project_id: trip.id, label: 'Travel insurance', amount_cents: euros(45), occurred_on: ago(12) })
  const office = add('projects', { name: 'Home office', started_on: ago(35) })
  add('project_expenses', { project_id: office.id, label: 'Desk', amount_cents: euros(320), occurred_on: ago(33) })
  add('project_expenses', { project_id: office.id, label: 'Monitor', amount_cents: euros(229), occurred_on: ago(20) })
  add('project_expenses', { project_id: office.id, label: 'Chair', amount_cents: euros(189), occurred_on: ago(6) })

  const lent = add('debts', {
    direction: 'lent', person: 'Sam', amount_cents: euros(300), currency: 'EUR', occurred_on: ago(45),
    note: 'Concert tickets',
  })
  add('debt_repayments', { debt_id: lent.id, amount_cents: euros(100), occurred_on: ago(20) })
  add('debts', {
    direction: 'borrowed', person: 'Alex', amount_cents: euros(150), currency: 'EUR', occurred_on: ago(9),
    note: 'Split the cabin booking',
  })

  return db
}

/**
 * Loads this browser's demo household, creating it on the first visit, and
 * signs the demo user in by storing a session where Supabase looks for one.
 */
export function startDemo() {
  setDb(readStoredDb() ?? seed())
  save()
  localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(demoSession()))
}
