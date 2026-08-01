import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { PageSkeleton } from '@/components/Skeleton'
import { RowAction } from '@/components/RowAction'
import { Card } from '@/components/Card'
import type { Category } from '@/lib/types'
import { useCategories, useArchiveCategory } from './useCategories'
import { CategoryForm } from './CategoryForm'

export function CategoriesPage() {
  const { data: categories, isLoading, error } = useCategories()
  const archive = useArchiveCategory()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)

  if (isLoading) return <PageSkeleton rows={2} />
  if (error) return <p role="alert" className="text-bad">Could not load categories.</p>

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Categories"
        action={<Button onClick={() => setEditing('new')}>Add category</Button>}
      />

      {categories?.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Categories group your expenses so the dashboard can break them down."
        />
      ) : (
        <Card variant="flush">
          <ul className="divide-y divide-slate-200">
            {categories?.map((category) => (
              <li key={category.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                <span className="flex-1 text-sm">{category.name}</span>
                <RowAction onClick={() => setEditing(category)}>Edit</RowAction>
                <RowAction tone="destructive" onClick={() => archive.mutate(category.id)}>
                  Archive
                </RowAction>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-xs text-muted">
        Archiving hides a category from new entries but keeps it on past expenses.
      </p>

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New category' : 'Edit category'}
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
