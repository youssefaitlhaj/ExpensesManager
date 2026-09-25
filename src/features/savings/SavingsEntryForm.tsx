import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DatePicker } from '@/components/DatePicker'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { SavingsEntry } from '@/lib/types'
import { useSettings } from '@/features/settings/useSettings'
import { useCreateSavingsEntry, useUpdateSavingsEntry } from './useSavingsEntries'

type Props = {
  entry?: SavingsEntry
  defaultDate: string
  onDone: () => void
}

type Direction = 'deposit' | 'withdrawal'

export function SavingsEntryForm({ entry, defaultDate, onDone }: Props) {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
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
      setServerError(mapDbError(err))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex gap-4">
        <legend className="mb-1.5 text-sm font-medium">{t('savings.direction')}</legend>
        {(
          [
            { value: 'deposit', label: t('savings.deposit') },
            { value: 'withdrawal', label: t('savings.withdrawal') },
          ] as const
        ).map((option) => (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="direction"
              value={option.value}
              checked={direction === option.value}
              onChange={() => setDirection(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      <Input
        label={t('expenses.amount')}
        inputMode="decimal"
        autoFocus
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
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{t(serverError as TranslationKey)}</p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>{t('common.cancel')}</Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>{t('common.save')}</Button>
      </div>
    </form>
  )
}
