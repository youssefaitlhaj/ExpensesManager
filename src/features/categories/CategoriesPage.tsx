import { useState } from 'react'
import { Button } from '@/components/Button'
import { Sheet } from '@/components/Sheet'
import { EmptyState } from '@/components/EmptyState'
import type { Category } from '@/lib/types'
import { useCategories, useArchiveCategory } from './useCategories'
import { CategoryForm } from './CategoryForm'

export function CategoriesPage() {
  const { data: categories, isLoading, error } = useCategories()
  const archive = useArchiveCategory()
  const [editing, setEditing] = useState<Category | 'new' | null>(null)

  if (isLoading) return <p className="text-muted">Loading…</p>
  if (error) return <p role="alert" className="text-bad">Could not load categories.</p>

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Categories</h1>
        <Button onClick={() => setEditing('new')}>Add category</Button>
      </div>

      {categories?.length === 0 ? (
        <EmptyState
          title="No categories yet"
          description="Categories group your expenses so the dashboard can break them down."
        />
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {categories?.map((category) => (
            <li key={category.id} className="flex items-center gap-3 px-4 py-3">
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: category.color }}
                aria-hidden="true"
              />
              <span className="flex-1 text-sm">{category.name}</span>
              <button
                type="button"
                onClick={() => setEditing(category)}
                className="text-sm text-accent"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => archive.mutate(category.id)}
                className="text-sm text-muted hover:text-bad"
              >
                Archive
              </button>
            </li>
          ))}
        </ul>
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
