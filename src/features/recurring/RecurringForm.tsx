import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useMonthParam } from '@/hooks/useMonthParam'
import { isSameMonth, monthOf, todayISO } from '@/lib/dates'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import type { RecurringRule, RepeatUnit } from '@/lib/types'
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
  const { t } = useTranslation()
  const { month } = useMonthParam()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
  const create = useCreateRule()
  const update = useUpdateRule()

  const [label, setLabel] = useState(rule?.label ?? '')
  const [amount, setAmount] = useState(rule ? (rule.amount_cents / 100).toFixed(2) : '')
  const [categoryId, setCategoryId] = useState(rule?.category_id ?? '')
  const [every, setEvery] = useState(String(rule?.repeat_every ?? 1))
  const [unit, setUnit] = useState<RepeatUnit>(rule?.repeat_unit ?? 'month')
  // A new rule's first charge defaults like a new expense's date: today in the
  // current month, the 1st in any other.
  const [startDate, setStartDate] = useState(
    rule?.start_date ?? (isSameMonth(month, new Date()) ? todayISO() : month),
  )
  const [active, setActive] = useState(rule?.is_active ?? true)
  const [isLoan, setIsLoan] = useState(rule?.is_loan ?? defaultIsLoan)
  // <input type="month"> works in 'YYYY-MM', one char shorter than the
  // MonthKey ('YYYY-MM-01') the rest of the app and the database use.
  const [endMonth, setEndMonth] = useState(rule?.end_month?.slice(0, 7) ?? '')

  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}

    if (label.trim() === '') next.label = 'errors.enterLabel'

    let cents = 0
    try {
      cents = parseAmount(amount, settings?.currency ?? 'USD')
      if (cents <= 0) next.amount = 'errors.amountMoreThanZero'
    } catch (err) {
      next.amount = (err as Error).message
    }

    if (!categoryId) next.category = 'errors.pickCategory'

    const everyNumber = Number(every)
    if (!Number.isInteger(everyNumber) || everyNumber < 1 || everyNumber > 366) {
      next.every = 'errors.pickInterval'
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) next.startDate = 'errors.pickDate'
    const startMonth = monthOf(startDate)

    // The database itself requires end_month >= start_month when set — check
    // it here too so the error reads in terms of the form's own fields
    // rather than a raw constraint violation.
    const endMonthValue = endMonth === '' ? null : `${endMonth}-01`
    if (endMonthValue && endMonthValue < startMonth) {
      next.endMonth = 'errors.endMonthTooEarly'
    }

    setErrors(next)
    if (Object.keys(next).length > 0) return

    const payload = {
      label: label.trim(),
      amount_cents: cents,
      category_id: categoryId,
      repeat_unit: unit,
      repeat_every: everyNumber,
      start_date: startDate,
      // Derived from start_date by the database too; sent so the payload
      // stays whole for anything still reading the old columns.
      day_of_month: Number(startDate.slice(8, 10)),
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
      <Input
        label={t('recurring.label')}
        autoFocus
        value={label}
        error={errors.label ? t(errors.label as TranslationKey) : undefined}
        onChange={(e) => setLabel(e.target.value)}
      />
      <Input
        label={t('expenses.amount')}
        inputMode="decimal"
        value={amount}
        error={errors.amount ? t(errors.amount as TranslationKey) : undefined}
        onChange={(e) => setAmount(e.target.value)}
      />

      <Select
        id="rule-category"
        label={t('expenses.category')}
        value={categoryId}
        error={errors.category ? t(errors.category as TranslationKey) : undefined}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">{t('expenses.selectEllipsis')}</option>
        {categories?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>

      <div className="flex items-start gap-2">
        <div className="w-24 shrink-0">
          <Input
            label={t('recurring.repeatsEvery')}
            type="number"
            inputMode="numeric"
            min={1}
            max={366}
            value={every}
            error={errors.every ? t(errors.every as TranslationKey) : undefined}
            onChange={(e) => setEvery(e.target.value)}
          />
        </div>
        {/* Visually labelled by "Repeats every" beside it; the hidden label
            names it on its own for screen readers. The unit's plural follows
            the number, so it reads "every 1 month" / "every 3 months". */}
        <div className="flex-1 pt-6">
          <Select
            id="rule-repeat-unit"
            label={t('recurring.repeatUnit')}
            hideLabel
            value={unit}
            onChange={(e) => setUnit(e.target.value as RepeatUnit)}
            className="w-full"
          >
            {(['day', 'week', 'month', 'year'] as const).map((u) => (
              <option key={u} value={u}>
                {t(`recurring.unit.${u}`, { count: Number(every) || 1 })}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <Input
        label={t('recurring.firstCharge')}
        type="date"
        value={startDate}
        error={errors.startDate ? t(errors.startDate as TranslationKey) : undefined}
        onChange={(e) => setStartDate(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">{t('recurring.firstChargeHint')}</p>

      <Input
        label={t('recurring.endMonthOptional')}
        type="month"
        value={endMonth}
        error={errors.endMonth ? t(errors.endMonth as TranslationKey) : undefined}
        onChange={(e) => setEndMonth(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">{t('recurring.endMonthHint')}</p>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {t('recurring.active')}
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isLoan} onChange={(e) => setIsLoan(e.target.checked)} />
        {t('recurring.isLoan')}
      </label>

      {errors.server && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{t(errors.server as TranslationKey)}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>{t('common.save')}</Button>
      </div>
    </form>
  )
}
