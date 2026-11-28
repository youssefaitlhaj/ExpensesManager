import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { Sheet } from '@/components/Sheet'
import { PageSkeleton } from '@/components/Skeleton'
import { projectProgress, type ProjectStatus } from '@/domain/projectProgress'
import { formatMoney, sumCents } from '@/lib/money'
import { useTranslation } from '@/lib/i18n'
import { useSettings } from '@/features/settings/useSettings'
import { useProjects } from './useProjects'
import { useProjectTotals } from './useProjectExpenses'
import { ProjectForm } from './ProjectForm'

const BAR_COLOR: Record<ProjectStatus, string> = {
  none: 'bg-line-strong',
  ok: 'bg-accent',
  warning: 'bg-warn',
  complete: 'bg-good',
  over: 'bg-bad',
}

export function ProjectsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: settings } = useSettings()
  const { data: projects, isLoading, error } = useProjects()
  const { data: totals } = useProjectTotals()

  const [adding, setAdding] = useState(false)

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (error)
    return (
      <p role="alert" className="text-bad">
        {t('projects.loadError')}
      </p>
    )

  const list = projects ?? []
  const money = (cents: number) => formatMoney(cents, settings.currency, settings.locale)
  const spentFor = (id: string) => totals?.get(id)?.spent_cents ?? 0
  const countFor = (id: string) => totals?.get(id)?.count ?? 0

  // Project spending never reaches the dashboard, so this line is the one place
  // the money being tracked outside the monthly budget is visible in total.
  const grandTotal = sumCents(list.map((project) => spentFor(project.id)))

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('projects.title')}
        subtitle={
          list.length > 0
            ? t('projects.summary', { total: money(grandTotal), count: list.length })
            : undefined
        }
        action={<Button onClick={() => setAdding(true)}>{t('projects.addProject')}</Button>}
      />

      {list.length === 0 ? (
        <EmptyState
          title={t('projects.noProjects')}
          description={t('projects.noProjectsDescription')}
          action={<Button onClick={() => setAdding(true)}>{t('projects.addProject')}</Button>}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((project, index) => {
            const spent = spentFor(project.id)
            const count = countFor(project.id)
            const { status, percent, remaining_cents, over_cents } = projectProgress(
              spent,
              project.target_cents,
            )
            const pct = Math.round(percent)

            return (
              <Card key={project.id} stagger={(Math.min(index, 5) + 1) as 1 | 2 | 3 | 4 | 5 | 6}>
                <Link
                  to={`/projects/${project.id}`}
                  className="flex items-baseline justify-between gap-3 rounded-md focus:outline-none focus:ring-2 focus:ring-accent-ink/30"
                >
                  <span className="truncate font-medium text-ink">{project.name}</span>
                  <Money
                    cents={spent}
                    currency={settings.currency}
                    locale={settings.locale}
                    className="shrink-0 tabular-nums"
                  />
                </Link>

                {project.target_cents != null && (
                  <div
                    role="progressbar"
                    aria-label={t('projects.targetUsage', { name: project.name })}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    data-level={status}
                    className="h-2 overflow-hidden rounded-full bg-surface-2"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[status]}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                )}

                <p className="text-xs text-muted">
                  {t('projects.expenseCount', { count })}
                  {project.target_cents != null && (
                    <>
                      {' · '}
                      {status === 'over' ? (
                        <span className="text-bad">
                          {t('projects.overTarget', { amount: money(over_cents) })}
                        </span>
                      ) : status === 'complete' ? (
                        <span className="text-good">{t('projects.targetReached')}</span>
                      ) : (
                        t('projects.leftOfTarget', {
                          remaining: money(remaining_cents ?? 0),
                          target: money(project.target_cents),
                        })
                      )}
                    </>
                  )}
                </p>
              </Card>
            )
          })}
        </div>
      )}

      <Sheet open={adding} title={t('projects.newProject')} onClose={() => setAdding(false)}>
        <ProjectForm
          onDone={(created) => {
            setAdding(false)
            // Straight into the new project: you created it to add expenses.
            if (created) navigate(`/projects/${created.id}`)
          }}
        />
      </Sheet>
    </section>
  )
}
