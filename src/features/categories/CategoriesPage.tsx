import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card } from '@/components/Card'
import { useTranslation } from '@/lib/i18n'
import type { Category } from '@/lib/types'
import { useCategories, useArchiveCategory } from './useCategories'
import { CategoryForm } from './CategoryForm'

/** Categories. Shown inside Settings (`embedded`), under a section heading instead of a page title. */
export function CategoriesPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const { data: categories, isLoading, error } = useCategories()
  const archive = useArchiveCategory()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)

  if (isLoading) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">{t('categories.loadError')}</p>

  return (
    <section className="flex flex-col gap-4">
      {embedded ? (
        <div className="flex items-center justify-between gap-3 px-1 pt-2">
          <h2 className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-muted">{t('categories.title')}</h2>
          <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>
            {t('categories.addCategory')}
          </Button>
        </div>
      ) : (
        <PageHeader
          title={t('categories.title')}
          action={<Button onClick={() => setEditing('new')}>{t('categories.addCategory')}</Button>}
        />
      )}

      {categories?.length === 0 ? (
        <EmptyState
          title={t('categories.noCategories')}
          description={t('categories.noCategoriesDescription')}
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-line">
            {categories?.map((category) => (
              <li key={category.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                <span className="flex-1 text-sm">{category.name}</span>
                <RowAction onClick={() => setEditing(category)}>{t('common.edit')}</RowAction>
                <RowAction tone="destructive" onClick={() => archive.mutate(category.id)}>
                  {t('common.archive')}
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted">{t('categories.archiveHint')}</p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? t('categories.newCategory') : t('categories.editCategory')}
        onClose={() => setEditing(null)}
      >
        <CategoryForm
          category={editing && editing !== 'new' ? editing : undefined}
          onDone={() => setEditing(null)}
        />
      </Sheet>
    </section>
  )
}
