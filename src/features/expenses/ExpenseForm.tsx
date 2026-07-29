import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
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
      setServerError(mapDbError(err))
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
