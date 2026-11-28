import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { mapDbError } from '@/lib/dbError'
import { useTranslation, type TranslationKey } from '@/lib/i18n'
import type { Category } from '@/lib/types'
import { useCreateCategory, useUpdateCategory } from './useCategories'

// Brand navy and gold lead, then the original spread of hues. Existing
// swatches are kept as-is so categories already using them keep their color.
const PALETTE = [
  '#1b2b4d',
  '#d4a13a',
  '#3b6ef6',
  '#12a150',
  '#7c5cff',
  '#0ea5b7',
  '#d4344a',
  '#db2777',
]

const schema = z.object({
  name: z.string().trim().min(1, 'errors.enterName').max(40, 'errors.nameTooLong'),
})

type FormValues = z.infer<typeof schema>

export function CategoryForm({ category, onDone }: { category?: Category; onDone: () => void }) {
  const { t } = useTranslation()
  const [color, setColor] = useState(category?.color ?? PALETTE[0])
  const [isFun, setIsFun] = useState(category?.is_fun ?? false)
  const [serverError, setServerError] = useState<string | null>(null)

  const create = useCreateCategory()
  const update = useUpdateCategory()

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: category?.name ?? '' },
  })

  const onSubmit = async ({ name }: FormValues) => {
    setServerError(null)
    try {
      if (category) {
        await update.mutateAsync({ id: category.id, name: name.trim(), color, is_fun: isFun })
      } else {
        await create.mutateAsync({ name: name.trim(), color, is_fun: isFun })
      }
      onDone()
    } catch (err) {
      setServerError(
        mapDbError(err, { '23505': 'errors.categoryNameExists' }),
      )
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <Input
        label={t('category.name')}
        autoFocus
        error={errors.name?.message ? t(errors.name.message as TranslationKey) : undefined}
        {...register('name')}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t('category.color')}</legend>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((option) => (
            <button
              key={option}
              type="button"
              aria-label={`Color ${option}`}
              aria-pressed={color === option}
              onClick={() => setColor(option)}
              style={{ backgroundColor: option }}
              className={`h-8 w-8 rounded-full ${color === option ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label={t('category.customColor')}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-8 w-12 cursor-pointer rounded border border-line-strong bg-surface p-0.5"
          />
          <span className="text-xs text-muted">{t('category.pickCustomColor')}</span>
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isFun} onChange={(e) => setIsFun(e.target.checked)} />
        {t('category.isFun')}
      </label>
      <p className="-mt-2 text-xs text-muted">{t('category.isFunHint')}</p>

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {t(serverError as TranslationKey)}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
