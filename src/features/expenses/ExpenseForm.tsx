import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DatePicker } from '@/components/DatePicker'
import { Select } from '@/components/Select'
import { Textarea } from '@/components/Textarea'
import { Sheet } from '@/components/Sheet'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { ExpenseWithCategory } from '@/lib/types'
import { useCategories } from '@/features/categories/useCategories'
import { useSettings } from '@/features/settings/useSettings'
import { useCreateExpense, useUpdateExpense } from './useExpenses'

const LABEL_MAX = 60
const NOTE_MAX = 1000

/** Two arrows pushing apart: the same "open this bigger" gesture as a
 *  textarea's resize grip, which is where the eye looks for it. */
function ExpandIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor"
         strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9" />
    </svg>
  )
}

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
  const [label, setLabel] = useState(expense?.label ?? '')
  const [note, setNote] = useState(expense?.note ?? '')
  const [noteOpen, setNoteOpen] = useState(false)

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
      label: label.trim() === '' ? null : label.trim(),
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

      <DatePicker label={t('expenses.date')} value={date} onChange={setDate} />
      <Input
        label={t('expenses.labelOptional')}
        maxLength={LABEL_MAX}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />

      {/* The description is one line here because that is all most expenses
          need; the expand button opens the same value in a dialog for the
          ones that need a paragraph. Both edit `note` directly, so closing
          the dialog is not a save step -- there is nothing to discard. */}
      <div className="relative">
        <Input
          label={t('expenses.descriptionOptional')}
          className="pr-11"
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setNoteOpen(true)}
          aria-label={t('expenses.expandDescription')}
          className="absolute bottom-1.5 right-1.5 rounded-md p-2 text-muted transition
                     hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent-ink/30"
        >
          <ExpandIcon />
        </button>
      </div>

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{t(serverError as TranslationKey)}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={pending}>{t('common.save')}</Button>
      </div>

      <Sheet
        nested
        open={noteOpen}
        title={t('expenses.description')}
        onClose={() => setNoteOpen(false)}
      >
        <div className="flex flex-col gap-4">
          <Textarea
            label={t('expenses.descriptionOptional')}
            hideLabel
            rows={8}
            autoFocus
            maxLength={NOTE_MAX}
            placeholder={t('expenses.descriptionPlaceholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs tabular-nums text-muted">
              {t('expenses.charactersLeft', { count: NOTE_MAX - note.length })}
            </span>
            <Button type="button" onClick={() => setNoteOpen(false)}>{t('common.done')}</Button>
          </div>
        </div>
      </Sheet>
    </form>
  )
}
