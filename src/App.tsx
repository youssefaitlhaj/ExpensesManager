import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { AppShell } from '@/components/AppShell'
import { UpdatePrompt } from '@/components/UpdatePrompt'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'
import { BudgetsPage } from '@/features/budgets/BudgetsPage'
import { RecurringPage } from '@/features/recurring/RecurringPage'
import { ForecastPage } from '@/features/forecast/ForecastPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { SavingsPage } from '@/features/savings/SavingsPage'
import { ProjectsPage } from '@/features/projects/ProjectsPage'
import { ProjectDetailPage } from '@/features/projects/ProjectDetailPage'
import { MorePage } from '@/features/more/MorePage'
import { DebtsPage } from '@/features/debts/DebtsPage'
import { DebtDetailPage } from '@/features/debts/DebtDetailPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell>
              <Outlet />
              <UpdatePrompt />
            </AppShell>
          </RequireAuth>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/expenses" element={<ExpensesPage />} />
        <Route path="/budgets" element={<BudgetsPage />} />
        <Route path="/savings" element={<SavingsPage />} />
        <Route path="/recurring" element={<RecurringPage />} />
        <Route path="/loans" element={<Navigate to="/recurring?show=loans" replace />} />
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:id" element={<ProjectDetailPage />} />
        <Route path="/forecast" element={<ForecastPage />} />
        <Route path="/sandbox" element={<Navigate to="/forecast?mode=scenario" replace />} />
        <Route path="/categories" element={<Navigate to="/settings#categories" replace />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/more" element={<MorePage />} />
        <Route path="/debts" element={<DebtsPage />} />
        <Route path="/debts/:id" element={<DebtDetailPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
