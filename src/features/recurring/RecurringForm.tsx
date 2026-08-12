import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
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
  const { t } = useTranslation()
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

    if (label.trim() === '') next.label = 'errors.enterLabel'

    let cents = 0
    try {
      cents = parseAmount(amount, settings?.currency ?? 'USD')
      if (cents <= 0) next.amount = 'errors.amountMoreThanZero'
    } catch (err) {
      next.amount = (err as Error).message
    }

    if (!categoryId) next.category = 'errors.pickCategory'

    const dayNumber = Number(day)
    if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 28) {
      next.day = 'errors.pickDay'
    }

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

      <Input
        label={t('recurring.dayOfMonth')}
        type="number"
        min={1}
        max={28}
        value={day}
        error={errors.day ? t(errors.day as TranslationKey) : undefined}
        onChange={(e) => setDay(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">{t('recurring.dayHint')}</p>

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
