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
import { sumCents } from '@/lib/money'
import { useSettings } from '@/features/settings/useSettings'
import { useProjects } from './useProjects'
import { useProjectTotals } from './useProjectExpenses'
import { ProjectForm } from './ProjectForm'

const BAR_COLOR: Record<ProjectStatus, string> = {
  none: 'bg-slate-300',
  ok: 'bg-accent',
  warning: 'bg-warn',
  complete: 'bg-good',
  over: 'bg-bad',
}

export function ProjectsPage() {
  const navigate = useNavigate()
  const { data: settings } = useSettings()
  const { data: projects, isLoading, error } = useProjects()
  const { data: totals } = useProjectTotals()

  const [adding, setAdding] = useState(false)

  if (isLoading || !settings) return <PageSkeleton rows={2} />
  if (error)
    return (
      <p role="alert" className="text-bad">
        Could not load projects.
      </p>
    )

  const list = projects ?? []
  const spentFor = (id: string) => totals?.get(id)?.spent_cents ?? 0
  const countFor = (id: string) => totals?.get(id)?.count ?? 0

  // Project spending never reaches the dashboard, so this line is the one place
  // the money being tracked outside the monthly budget is visible in total.
  const grandTotal = sumCents(list.map((project) => spentFor(project.id)))

  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title="Projects"
        subtitle={
          list.length > 0 ? (
            <>
              <Money
                cents={grandTotal}
                currency={settings.currency}
                locale={settings.locale}
                className="font-medium text-ink"
              />
              {` across ${list.length} ${list.length === 1 ? 'project' : 'projects'} — tracked outside your monthly budget`}
            </>
          ) : undefined
        }
        action={<Button onClick={() => setAdding(true)}>Add project</Button>}
      />

      {list.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Track a one-off goal — a driving licence, a move, a laptop — on its own ledger, separate from your monthly budget."
          action={<Button onClick={() => setAdding(true)}>Add project</Button>}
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
                  className="flex items-baseline justify-between gap-3 rounded-md focus:outline-none focus:ring-2 focus:ring-accent/30"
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
                    aria-label={`${project.name} target usage`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    data-level={status}
                    className="h-2 overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-700 ease-out ${BAR_COLOR[status]}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                )}

                <p className="text-xs text-muted">
                  {count === 1 ? '1 expense' : `${count} expenses`}
                  {project.target_cents != null && (
                    <>
                      {' · '}
                      {status === 'over' ? (
                        <span className="text-bad">
                          <Money
                            cents={over_cents}
                            currency={settings.currency}
                            locale={settings.locale}
                          />{' '}
                          over target
                        </span>
                      ) : status === 'complete' ? (
                        <span className="text-good">Target reached</span>
                      ) : (
                        <>
                          <Money
                            cents={remaining_cents ?? 0}
                            currency={settings.currency}
                            locale={settings.locale}
                          />{' '}
                          left of{' '}
                          <Money
                            cents={project.target_cents}
                            currency={settings.currency}
                            locale={settings.locale}
                          />
                        </>
                      )}
                    </>
                  )}
                </p>
              </Card>
            )
          })}
        </div>
      )}

      <Sheet open={adding} title="New project" onClose={() => setAdding(false)}>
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
