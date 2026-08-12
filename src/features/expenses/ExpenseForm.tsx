import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { ExpenseWithCategory } from '@/lib/types'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import { useCreateExpense, useUpdateExpense } from './useExpenses'

type Props = {
  expense?: ExpenseWithCategory
  defaultDate: string
  onDone: () => void
}

export function ExpenseForm({ expense, defaultDate, onDone }: Props) {
  const { t } = useTranslation()
  const { data: categories } = useCategories()
  const { data: settings } = useSettings()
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
      cents = parseAmount(amount, settings?.currency ?? 'USD')
    } catch (err) {
      setAmountError((err as Error).message)
      return
    }
    if (cents <= 0) {
      setAmountError('errors.amountMoreThanZero')
      return
    }
    if (!categoryId) {
      setCategoryError('errors.pickCategory')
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
      setServerError(mapDbError(err))
    }
  }

  const pending = create.isPending || update.isPending

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label={t('expenses.amount')}
        inputMode="decimal"
        autoFocus
        value={amount}
        error={amountError ? t(amountError as TranslationKey) : undefined}
        onChange={(e) => setAmount(e.target.value)}
      />

      <Select
        id="category"
        label={t('expenses.category')}
        value={categoryId}
        error={categoryError ? t(categoryError as TranslationKey) : undefined}
        onChange={(e) => setCategoryId(e.target.value)}
      >
        <option value="">{t('expenses.selectEllipsis')}</option>
        {categories?.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </Select>

      <Input label={t('expenses.date')} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <Input
        label={t('expenses.noteOptional')}
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{t(serverError as TranslationKey)}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={pending}>{t('common.save')}</Button>
      </div>
    </form>
  )
}
