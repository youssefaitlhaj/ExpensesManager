import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { DatePicker } from '@/components/DatePicker'
import { formatMoney, parseAmount, toAmountInput } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { todayISO } from '@/lib/dates'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { DebtWithRepayments } from '@/lib/types'
import { remainingCents, useAddRepayment } from './useDebts'

/** Record part (or all) of a debt being paid back. Can't go over what's left. */
export function RepaymentForm({ debt, locale, onDone }: { debt: DebtWithRepayments; locale: string; onDone: () => void }) {
  const { t } = useTranslation()
  const repay = useAddRepayment()
  const left = remainingCents(debt)
  const [amount, setAmount] = useState(toAmountInput(left, debt.currency))
  const [date, setDate] = useState(todayISO())
  const [error, setError] = useState<string | null>(null)
  const leftText = formatMoney(left, debt.currency, locale)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    let cents = 0
    try {
      cents = parseAmount(amount, debt.currency)
    } catch (err) {
      setError((err as Error).message)
      return
    }
    if (cents <= 0) return setError('errors.amountMoreThanZero')
    if (cents > left) return setError('debts.errors.overLeft')
    try {
      await repay.mutateAsync({ id: crypto.randomUUID(), debt_id: debt.id, amount_cents: cents, occurred_on: date })
      onDone()
    } catch (err) {
      setError(mapDbError(err))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <p className="text-sm text-muted">
        {debt.direction === 'lent'
          ? t('debts.repayLentPrompt', { person: debt.person, amount: leftText })
          : t('debts.repayBorrowedPrompt', { person: debt.person, amount: leftText })}
      </p>
      <div className="grid grid-cols-2 items-start gap-3 [&>*]:min-w-0">
        <Input
          label={`${t('expenses.amount')} (${debt.currency})`}
          inputMode="decimal"
          value={amount}
          error={error ? t(error as TranslationKey, { amount: leftText }) : undefined}
          onChange={(e) => setAmount(e.target.value)}
        />
        <DatePicker label={t('expenses.date')} value={date} onChange={setDate} />
      </div>
      <button
        type="button"
        onClick={() => setAmount(toAmountInput(left, debt.currency))}
        className="-mt-1 self-start text-sm font-semibold text-accent-ink hover:opacity-80"
      >
        {t('debts.allOfIt', { amount: leftText })}
      </button>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={repay.isPending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
