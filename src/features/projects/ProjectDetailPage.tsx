import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/Button'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { RowAction } from '@/components/RowAction'
import { Sheet } from '@/components/Sheet'
import { PageSkeleton } from '@/components/Skeleton'
import { sumCents } from '@/lib/money'
import { todayISO } from '@/lib/dates'
import { useSettings } from '@/features/settings/useSettings'
import type { ProjectExpense } from '@/lib/types'
import { useProject, useDeleteProject } from './useProjects'
import { useProjectExpenses, useDeleteProjectExpense } from './useProjectExpenses'
import { ProjectProgress } from './ProjectProgress'
import { ProjectForm } from './ProjectForm'
import { ProjectExpenseForm } from './ProjectExpenseForm'
import { ProjectExpenseList } from './ProjectExpenseList'

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: settings } = useSettings()
  const { data: project, isLoading, error } = useProject(id)
  const { data: expenses, isLoading: expensesLoading } = useProjectExpenses(id)
  const removeExpense = useDeleteProjectExpense(id ?? '')
  const removeProject = useDeleteProject()

  const [editing, setEditing] = useState<ProjectExpense | 'new' | null>(null)
  const [editingProject, setEditingProject] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  if (isLoading || expensesLoading || !settings) return <PageSkeleton rows={2} />
  if (error)
    return (
      <p role="alert" className="text-bad">
        Could not load this project.
      </p>
    )

  if (!project)
    return (
      <EmptyState
        title="Project not found"
        description="It may have been deleted."
        action={
          <Link to="/projects">
            <Button variant="secondary">Back to projects</Button>
          </Link>
        }
      />
    )

  const list = expenses ?? []
  const spent = sumCents(list.map((expense) => expense.amount_cents))

  // The list arrives newest-first, so the ends of it are the range.
  const range =
    list.length > 0
      ? { from: list[list.length - 1].occurred_on, to: list[0].occurred_on }
      : undefined

  return (
    <section className="flex flex-col gap-4">
      <Link to="/projects" className="text-sm text-accent hover:text-accent-soft">
        ← Projects
      </Link>

      <PageHeader
        title={project.name}
        subtitle={project.note ?? undefined}
        action={
          <div className="flex shrink-0 items-center gap-2">
            <RowAction aria-label="Edit project" onClick={() => setEditingProject(true)}>
              Edit
            </RowAction>
            <RowAction
              tone="destructive"
              aria-label="Delete project"
              onClick={() => setConfirmingDelete(true)}
            >
              Delete
            </RowAction>
          </div>
        }
      />

      <ProjectProgress
        name={project.name}
        spentCents={spent}
        targetCents={project.target_cents}
        currency={settings.currency}
        locale={settings.locale}
        range={range}
      />

      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')}>Add expense</Button>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title="Nothing spent yet"
          description="Add what you've paid so far — fees, lessons, documents — and this project will keep its own running total."
          action={<Button onClick={() => setEditing('new')}>Add expense</Button>}
        />
      ) : (
        <ProjectExpenseList
          expenses={list}
          currency={settings.currency}
          locale={settings.locale}
          onEdit={setEditing}
          onDelete={(expenseId) => removeExpense.mutate(expenseId)}
        />
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? 'New expense' : 'Edit expense'}
        onClose={() => setEditing(null)}
      >
        <ProjectExpenseForm
          projectId={project.id}
          expense={editing && editing !== 'new' ? editing : undefined}
          defaultDate={todayISO()}
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <Sheet
        open={editingProject}
        title="Edit project"
        onClose={() => setEditingProject(false)}
      >
        <ProjectForm project={project} onDone={() => setEditingProject(false)} />
      </Sheet>

      <ConfirmDialog
        open={confirmingDelete}
        title={`Delete ${project.name}?`}
        description={
          list.length === 0
            ? 'This project has no expenses yet.'
            : `Its ${list.length === 1 ? '1 expense' : `${list.length} expenses`} will be deleted too. This cannot be undone.`
        }
        confirmLabel="Delete project"
        onConfirm={() => {
          setConfirmingDelete(false)
          removeProject.mutate(project.id, { onSuccess: () => navigate('/projects') })
        }}
        onCancel={() => setConfirmingDelete(false)}
      />
    </section>
  )
}
