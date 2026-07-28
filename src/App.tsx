import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { AppShell } from '@/components/AppShell'
import { CategoriesPage } from '@/features/categories/CategoriesPage'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'
import { RecurringPage } from '@/features/recurring/RecurringPage'
import { SettingsPage } from '@/features/settings/SettingsPage'

// Replaced task by task as each page lands.
function Stub({ name }: { name: string }) {
  return <h1 className="text-lg font-semibold">{name}</h1>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell>
              <Outlet />
            </AppShell>
          </RequireAuth>
        }
      >
        <Route path="/" element={<Stub name="Dashboard" />} />
        <Route path="/expenses" element={<ExpensesPage />} />
        <Route path="/budgets" element={<Stub name="Budgets" />} />
        <Route path="/recurring" element={<RecurringPage />} />
        <Route path="/categories" element={<CategoriesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
