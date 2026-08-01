import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useMonthParam } from '@/hooks/useMonthParam'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import type { RecurringRule } from '@/lib/types'
import { useCreateRule, useUpdateRule } from './useRecurringRules'

export function RecurringForm({
  rule,
  onDone,
  defaultIsLoan = false,
}: {
  rule?: RecurringRule
  onDone: () => void
  defaultIsLoan?: boolean
}) {
  const { month } = useMonthParam()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const create = useCreateRule()
  const update = useUpdateRule()

  const [label, setLabel] = useState(rule?.label ?? '')
  const [amount, setAmount] = useState(rule ? (rule.amount_cents / 100).toFixed(2) : '')
  const [categoryId, setCategoryId] = useState(rule?.category_id ?? '')
  const [day, setDay] = useState(String(rule?.day_of_month ?? 1))
  const [active, setActive] = useState(rule?.is_active ?? true)
  const [isLoan, setIsLoan] = useState(rule?.is_loan ?? defaultIsLoan)
  // <input type="month"> works in 'YYYY-MM', one char shorter than the
  // MonthKey ('YYYY-MM-01') the rest of the app and the database use.
  const [endMonth, setEndMonth] = useState(rule?.end_month?.slice(0, 7) ?? '')

  const startMonth = rule?.start_month ?? month

  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}

    if (label.trim() === '') next.label = 'Enter a label'

    let cents = 0
    try {
      cents = parseAmount(amount, settings?.currency ?? 'USD')
      if (cents <= 0) next.amount = 'Amount must be more than zero'
    } catch (err) {
      next.amount = (err as Error).message
    }

    if (!categoryId) next.category = 'Pick a category'

    const dayNumber = Number(day)
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 28) {
      next.day = 'Pick a day from 1 to 28'
    }

    // The database itself requires end_month >= start_month when set — check
    // it here too so the error reads in terms of the form's own fields
    // rather than a raw constraint violation.
    const endMonthValue = endMonth === '' ? null : `${endMonth}-01`
    if (endMonthValue && endMonthValue < startMonth) {
      next.endMonth = 'End month must be on or after the start month'
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return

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

    try {
      if (rule) {
        await update.mutateAsync({ id: rule.id, ...payload })
      } else {
        await create.mutateAsync(payload)
      }
      onDone()
    } catch (err) {
      setErrors({ server: mapDbError(err) })
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input label="Label" autoFocus value={label} error={errors.label} onChange={(e) => setLabel(e.target.value)} />
      <Input label="Amount" inputMode="decimal" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />

      <Select
        id="rule-category"
        label="Category"
        value={categoryId}
        error={errors.category}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">Select…</option>
        {categories?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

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

      <Input
        label="End month (optional)"
        type="month"
        value={endMonth}
        error={errors.endMonth}
        onChange={(e) => setEndMonth(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">
        Leave blank to repeat indefinitely, or pick the last month this should still apply — it
        stops generating expenses in any month after that on its own, no need to come back and
        pause or delete it.
      </p>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Active
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isLoan} onChange={(e) => setIsLoan(e.target.checked)} />
        This is a loan or credit payment
      </label>

      {errors.server && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{errors.server}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>Save</Button>
      </div>
    </form>
  )
}
