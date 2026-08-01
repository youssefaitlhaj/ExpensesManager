import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { mapDbError } from '@/lib/dbError'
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
  name: z.string().trim().min(1, 'Enter a name').max(40, 'Keep it under 40 characters'),
})

type FormValues = z.infer<typeof schema>

export function CategoryForm({ category, onDone }: { category?: Category; onDone: () => void }) {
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
        mapDbError(err, { '23505': 'A category with that name already exists' }),
      )
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
      <Input label="Name" autoFocus error={errors.name?.message} {...register('name')} />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((option) => (
            <button
              key={option}
              type="button"
              aria-label={`Color ${option}`}
              aria-pressed={color === option}
              onClick={() => setColor(option)}
              style={{ backgroundColor: option }}
              className={`h-8 w-8 rounded-full ${color === option ? 'ring-2 ring-ink ring-offset-2' : ''}`}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <input
            type="color"
            aria-label="Custom color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-8 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
          />
          <span className="text-xs text-muted">Or pick any custom color</span>
        </div>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isFun} onChange={(e) => setIsFun(e.target.checked)} />
        This is fun spending
      </label>
      <p className="-mt-2 text-xs text-muted">
        Expenses in this category count against your Monthly Fun allowance instead of your
        regular budgets and spending totals.
      </p>

      {serverError && (
        <p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {serverError}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Save
        </Button>
      </div>
    </form>
  )
}
