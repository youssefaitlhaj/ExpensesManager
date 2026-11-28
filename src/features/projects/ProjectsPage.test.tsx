import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { I18nProvider } from '@/lib/i18n'
import { ProjectsPage } from './ProjectsPage'
import type { Project } from '@/lib/types'
import type { ProjectTotal } from './useProjectExpenses'

const projectsResult = { data: [] as Project[], isLoading: false, error: null as unknown }
const totalsResult = { data: new Map<string, ProjectTotal>() }

vi.mock('./useProjects', () => ({
  useProjects: () => projectsResult,
}))

vi.mock('./useProjectExpenses', () => ({
  useProjectTotals: () => totalsResult,
}))

vi.mock('./ProjectForm', () => ({
  ProjectForm: () => <div>project form</div>,
}))

vi.mock('@/features/settings/useSettings', () => ({
  useSettings: () => ({
    data: { household_id: 'h', currency: 'USD', locale: 'en-US', save_percent: 60 },
    isLoading: false,
  }),
}))

const project = (over: Partial<Project>): Project => ({
  id: 'p1',
  household_id: 'h',
  name: 'Driving licence',
  target_cents: 500000,
  currency: null,
  started_on: '2026-08-01',
  note: null,
  created_at: '2026-08-01T00:00:00Z',
  ...over,
})

// An explicit locale, always: with no `locale` the provider falls back to
// localStorage, which this jsdom setup does not provide.
function renderPage(locale = 'en-US') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale={locale}>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  projectsResult.data = []
  projectsResult.isLoading = false
  projectsResult.error = null
  totalsResult.data = new Map()
})

describe('ProjectsPage', () => {
  it('invites you to create one when there are none', () => {
    renderPage()
    expect(screen.getByText('No projects yet')).toBeInTheDocument()
  })

  it('shows each project with its spend and what is left of the target', () => {
    projectsResult.data = [project({})]
    totalsResult.data = new Map([['p1', { spent_cents: 150000, count: 2 }]])

    renderPage()

    expect(screen.getByText('Driving licence')).toBeInTheDocument()
    expect(screen.getByText('2 expenses', { exact: false })).toBeInTheDocument()
    expect(screen.getByLabelText('Driving licence target usage')).toHaveAttribute(
      'aria-valuenow',
      '30',
    )
  })

  it('links each project to its own page', () => {
    projectsResult.data = [project({})]
    renderPage()

    expect(screen.getByRole('link', { name: /Driving licence/ })).toHaveAttribute(
      'href',
      '/projects/p1',
    )
  })

  it('totals every project in the header, since none of it reaches the dashboard', () => {
    projectsResult.data = [project({}), project({ id: 'p2', name: 'Move', target_cents: null })]
    totalsResult.data = new Map([
      ['p1', { spent_cents: 150000, count: 2 }],
      ['p2', { spent_cents: 270000, count: 1 }],
    ])

    renderPage()

    expect(
      screen.getByText('$4,200.00 across 2 projects — tracked outside your monthly budget'),
    ).toBeInTheDocument()
  })

  it('renders a project with no target as a running total only', () => {
    projectsResult.data = [project({ target_cents: null })]
    totalsResult.data = new Map([['p1', { spent_cents: 150000, count: 1 }]])

    renderPage()

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.getByText('1 expense', { exact: false })).toBeInTheDocument()
  })

  it('counts a project with no expenses as zero rather than omitting it', () => {
    projectsResult.data = [project({})]
    renderPage()

    expect(screen.getByText('0 expenses', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/across 1 project/)).toBeInTheDocument()
  })

  it('renders in French, including the pluralised counts', () => {
    projectsResult.data = [project({ name: 'Permis de conduire' })]
    totalsResult.data = new Map([['p1', { spent_cents: 150000, count: 2 }]])

    renderPage('fr-FR')

    expect(screen.getByText('Projets')).toBeInTheDocument()
    expect(screen.getByText('Ajouter un projet')).toBeInTheDocument()
    expect(screen.getByText(/2 dépenses/)).toBeInTheDocument()
    expect(screen.getByText(/suivi en dehors de votre budget mensuel/)).toBeInTheDocument()
  })

  it('picks the singular French form for one project', () => {
    projectsResult.data = []
    renderPage('fr-FR')

    expect(screen.getByText('Aucun projet pour l’instant')).toBeInTheDocument()
  })

  it('reports a load failure', () => {
    projectsResult.error = new Error('nope')
    renderPage()

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load projects.')
  })
})
