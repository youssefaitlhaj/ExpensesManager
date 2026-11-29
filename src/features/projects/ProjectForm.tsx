import { useState, type FormEvent } from 'react'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Textarea } from '@/components/Textarea'
import { DatePicker } from '@/components/DatePicker'
import { parseAmount } from '@/lib/money'
import { mapDbError } from '@/lib/dbError'
import { todayISO } from '@/lib/dates'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import type { Project } from '@/lib/types'
import { useCreateProject, useUpdateProject } from './useProjects'
import { Select } from '@/components/Select'
import { CURRENCIES, toAmountInput } from '@/lib/money'

type Props = {
  project?: Project
  onDone: (project?: Project) => void
}

// mapDbError's overrides are translation keys, not English text.
const DUPLICATE_NAME = { '23505': 'errors.projectNameExists' }

/** Matches projects_note_check (migration 0020). */
const NOTE_MAX = 1000

export function ProjectForm({ project, onDone }: Props) {
  const { t } = useTranslation()
  const { data: settings } = useSettings()
  const create = useCreateProject()
  const update = useUpdateProject()

  const [name, setName] = useState(project?.name ?? '')
  const [currency, setCurrency] = useState(project?.currency ?? settings?.currency ?? 'USD')
  const [target, setTarget] = useState(
    project?.target_cents != null ? toAmountInput(project.target_cents, project.currency ?? settings?.currency ?? 'USD') : '',
  )
  const [startedOn, setStartedOn] = useState(project?.started_on ?? todayISO())
  const [note, setNote] = useState(project?.note ?? '')

  const [nameError, setNameError] = useState<string | null>(null)
  const [targetError, setTargetError] = useState<string | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setNameError(null)
    setTargetError(null)
    setServerError(null)

    if (name.trim() === '') {
      setNameError('errors.enterProjectName')
      return
    }

    // Blank is the documented way to say "no target", so it is not an error.
    let targetCents: number | null = null
    if (target.trim() !== '') {
      try {
        targetCents = parseAmount(target, currency)
      } catch (err) {
        setTargetError((err as Error).message)
        return
      }
      if (targetCents <= 0) {
        setTargetError('errors.targetMoreThanZero')
        return
      }
    }

    const payload = {
      name: name.trim(),
      target_cents: targetCents,
      // Saved as null when it's the household's, so a project follows a later
      // change of household currency unless it was given its own.
      currency: currency === settings?.currency ? null : currency,
      started_on: startedOn,
      note: note.trim() === '' ? null : note.trim(),
    }

    try {
      if (project) {
        await update.mutateAsync({ id: project.id, ...payload })
        onDone()
      } else {
        const created = await create.mutateAsync(payload)
        onDone(created)
      }
    } catch (err) {
      const message = mapDbError(err, DUPLICATE_NAME)
      // A duplicate name is a problem with the name field, not the request.
      if ((err as { code?: string })?.code === '23505') setNameError(message)
      else setServerError(message)
    }
  }

  const pending = create.isPending || update.isPending

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label={t('projects.name')}
        autoFocus
        maxLength={60}
        value={name}
        error={nameError ? t(nameError as TranslationKey) : undefined}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="grid grid-cols-2 items-start gap-3 [&>*]:min-w-0">
        <Input
          label={t('projects.targetOptional')}
          inputMode="decimal"
          value={target}
          error={targetError ? t(targetError as TranslationKey) : undefined}
          onChange={(e) => setTarget(e.target.value)}
        />
        <Select
          id="project-currency"
          label={t('projects.currency')}
          value={currency}
          onChange={setCurrency}
          options={[...new Set([settings?.currency ?? 'USD', ...CURRENCIES])].map((c) => ({ value: c, label: c }))}
        />
      </div>
      <p className="-mt-2 text-xs text-muted">{project ? t('projects.currencyChangeHint') : t('projects.currencyHint')}</p>

      <DatePicker label={t('projects.startedOn')} value={startedOn} onChange={setStartedOn} />

      <div className="flex flex-col gap-1">
        <Textarea
          label={t('expenses.noteOptional')}
          rows={4}
          maxLength={NOTE_MAX}
          className="resize-y"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <span className="self-end text-xs tabular-nums text-muted">
          {t('expenses.charactersLeft', { count: NOTE_MAX - note.length })}
        </span>
      </div>

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {t(serverError as TranslationKey)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => onDone()}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={pending}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
