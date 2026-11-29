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
import { useTranslation } from '@/lib/i18n'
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
  const { t } = useTranslation()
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
        {t('projects.detailLoadError')}
      </p>
    )

  if (!project)
    return (
      <EmptyState
        title={t('projects.notFound')}
        description={t('projects.notFoundDescription')}
        action={
          <Link to="/projects">
            <Button variant="secondary">{t('projects.backToProjects')}</Button>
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

  const currency = project.currency ?? settings.currency

  return (
    <section className="flex flex-col gap-4">
      <Link to="/projects" className="text-sm text-accent-ink hover:text-accent-ink/80">
        {t('projects.backLink')}
      </Link>

      <PageHeader
        title={project.name}
        subtitle={project.note ? <span className="whitespace-pre-line">{project.note}</span> : undefined}
        action={
          <div className="flex shrink-0 items-center gap-2">
            <RowAction
              aria-label={t('projects.editProject')}
              onClick={() => setEditingProject(true)}
            >
              {t('common.edit')}
            </RowAction>
            <RowAction
              tone="destructive"
              aria-label={t('projects.deleteProject')}
              onClick={() => setConfirmingDelete(true)}
            >
              {t('common.delete')}
            </RowAction>
          </div>
        }
      />

      <ProjectProgress
        name={project.name}
        spentCents={spent}
        targetCents={project.target_cents}
        currency={currency}
        locale={settings.locale}
        range={range}
      />

      <div className="flex justify-end">
        <Button onClick={() => setEditing('new')}>{t('projects.addExpense')}</Button>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title={t('projects.nothingSpent')}
          description={t('projects.nothingSpentDescription')}
          action={<Button onClick={() => setEditing('new')}>{t('projects.addExpense')}</Button>}
        />
      ) : (
        <ProjectExpenseList
          expenses={list}
          currency={currency}
          locale={settings.locale}
          onEdit={setEditing}
          onDelete={(expenseId) => removeExpense.mutate({ id: expenseId })}
        />
      )}

      <Sheet
        open={editing !== null}
        title={editing === 'new' ? t('projects.newExpense') : t('projects.editExpense')}
        onClose={() => setEditing(null)}
      >
        <ProjectExpenseForm
          projectId={project.id}
          currency={currency}
          expense={editing && editing !== 'new' ? editing : undefined}
          defaultDate={todayISO()}
          onDone={() => setEditing(null)}
        />
      </Sheet>

      <Sheet
        open={editingProject}
        title={t('projects.editProject')}
        onClose={() => setEditingProject(false)}
      >
        <ProjectForm project={project} onDone={() => setEditingProject(false)} />
      </Sheet>

      <ConfirmDialog
        open={confirmingDelete}
        title={t('projects.deleteConfirmTitle', { name: project.name })}
        description={
          list.length === 0
            ? t('projects.deleteConfirmEmpty')
            : t('projects.deleteConfirmWithExpenses', { count: list.length })
        }
        confirmLabel={t('projects.deleteProject')}
        onConfirm={() => {
          setConfirmingDelete(false)
          removeProject.mutate(project.id, { onSuccess: () => navigate('/projects') })
        }}
        onCancel={() => setConfirmingDelete(false)}
      />
    </section>
  )
}
