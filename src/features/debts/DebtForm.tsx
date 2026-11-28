import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Select } from '@/components/Select'
import { Segmented } from '@/components/Segmented'
import { DatePicker } from '@/components/DatePicker'
import { CURRENCIES, parseAmount, toAmountInput, formatMoney } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { todayISO } from '@/lib/dates'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import type { DebtWithRepayments } from '@/lib/types'
import { repaidCents, useCreateDebt, useDeleteDebt, useUpdateDebt } from './useDebts'

type Props = {
  debt?: DebtWithRepayments
  onDone: () => void
  /** Called after the debt is deleted, so the caller can leave its page. */
  onDeleted?: () => void
}

/** Add or edit money lent to or borrowed from a person. */
export function DebtForm({ debt, onDone, onDeleted }: Props) {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  const create = useCreateDebt()
  const update = useUpdateDebt()
  const remove = useDeleteDebt()

  const [direction, setDirection] = useState<'lent' | 'borrowed'>(debt?.direction ?? 'lent')
  const [person, setPerson] = useState(debt?.person ?? '')
  const [currency, setCurrency] = useState(debt?.currency ?? settings?.currency ?? 'USD')
  const [amount, setAmount] = useState(debt ? toAmountInput(debt.amount_cents, debt.currency) : '')
  const [date, setDate] = useState(debt?.occurred_on ?? todayISO())
  const [note, setNote] = useState(debt?.note ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (person.trim() === '') next.person = direction === 'lent' ? 'debts.errors.whoLent' : 'debts.errors.whoBorrowed'
    let cents = 0
    try {
      cents = parseAmount(amount, currency)
      if (cents <= 0) next.amount = 'errors.amountMoreThanZero'
    } catch (err) {
      next.amount = (err as Error).message
    }
    if (debt && !next.amount && cents < repaidCents(debt)) next.amount = 'debts.errors.belowRepaid'
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const payload = {
      direction,
      person: person.trim(),
      amount_cents: cents,
      currency,
      occurred_on: date,
      note: note.trim() === '' ? null : note.trim(),
    }
    try {
      if (debt) await update.mutateAsync({ id: debt.id, ...payload })
      else await create.mutateAsync({ id: crypto.randomUUID(), ...payload })
      onDone()
    } catch (err) {
      setErrors({ server: mapDbError(err) })
    }
  }

  const repaid = debt ? repaidCents(debt) : 0

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Segmented
        label={t('debts.direction')}
        value={direction}
        onChange={setDirection}
        options={[
          { value: 'lent', label: t('debts.iLent') },
          { value: 'borrowed', label: t('debts.iBorrowed') },
        ]}
      />
      <Input
        label={direction === 'lent' ? t('debts.whoLent') : t('debts.whoBorrowed')}
        placeholder={t('debts.namePlaceholder')}
        maxLength={60}
        value={person}
        error={errors.person ? t(errors.person as TranslationKey) : undefined}
        onChange={(e) => setPerson(e.target.value)}
      />
      <div className="grid grid-cols-2 items-start gap-3 [&>*]:min-w-0">
        <Input
          label={t('expenses.amount')}
          inputMode="decimal"
          value={amount}
          error={
            errors.amount
              ? t(errors.amount as TranslationKey, { amount: formatMoney(repaid, currency, settings?.locale) })
              : undefined
          }
          onChange={(e) => setAmount(e.target.value)}
        />
        <Select
          id="debt-currency"
          label={t('projects.currency')}
          value={currency}
          onChange={setCurrency}
          options={[...new Set([settings?.currency ?? 'USD', ...CURRENCIES])].map((c) => ({ value: c, label: c }))}
        />
      </div>
      <DatePicker label={t('expenses.date')} value={date} onChange={setDate} />
      <Input
        label={t('expenses.noteOptional')}
        placeholder={t('debts.notePlaceholder')}
        maxLength={200}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <p className="-mt-2 text-xs text-muted">{debt ? t('debts.editHint') : t('debts.keptApart')}</p>

      {errors.server && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {t(errors.server as TranslationKey)}
        </p>
      )}

      <div className="flex items-center gap-2">
        {debt && (
          <button
            type="button"
            className="h-10 rounded-lg px-3 text-sm font-medium text-bad transition hover:bg-bad/10"
            onClick={() => {
              remove.mutate(debt.id)
              onDone()
              onDeleted?.()
            }}
          >
            {t('common.delete')}
          </button>
        )}
        <div className="flex-1" />
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={create.isPending || update.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
