import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DatePicker } from '@/components/DatePicker'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import type { ProjectExpense } from '@/lib/types'
import { useCreateProjectExpense, useUpdateProjectExpense } from './useProjectExpenses'

type Props = {
  projectId: string
  expense?: ProjectExpense
  defaultDate: string
  onDone: () => void
}

export function ProjectExpenseForm({ projectId, expense, defaultDate, onDone }: Props) {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  const create = useCreateProjectExpense(projectId)
  const update = useUpdateProjectExpense(projectId)

  const [label, setLabel] = useState(expense?.label ?? '')
  const [amount, setAmount] = useState(expense ? (expense.amount_cents / 100).toFixed(2) : '')
  const [date, setDate] = useState(expense?.occurred_on ?? defaultDate)
  const [note, setNote] = useState(expense?.note ?? '')

  const [labelError, setLabelError] = useState<string | null>(null)
  const [amountError, setAmountError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLabelError(null)
    setAmountError(null)
    setServerError(null)

    if (label.trim() === '') {
      setLabelError('errors.enterExpenseLabel')
      return
    }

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

    const payload = {
      label: label.trim(),
      amount_cents: cents,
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
        label={t('projects.whatFor')}
        autoFocus
        maxLength={60}
        value={label}
        error={labelError ? t(labelError as TranslationKey) : undefined}
        onChange={(e) => setLabel(e.target.value)}
      />

      <Input
        label={t('expenses.amount')}
        inputMode="decimal"
        value={amount}
        error={amountError ? t(amountError as TranslationKey) : undefined}
        onChange={(e) => setAmount(e.target.value)}
      />

      <DatePicker label={t('expenses.date')} value={date} onChange={setDate} />

      <Input
        label={t('expenses.noteOptional')}
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {t(serverError as TranslationKey)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={pending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
