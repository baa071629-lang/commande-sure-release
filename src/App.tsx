import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { PinGate } from './features/auth/PinGate'
import { useBackgroundLock } from './features/auth/useBackgroundLock'
import { ThemeEffect } from './features/settings/ThemeEffect'
import { AppLayout } from './components/AppLayout'
import { Toaster } from './components/Toaster'
import { getSettings } from './db/settingsRepo'
import { useAutoBackup } from './lib/useAutoBackup'

const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const OrdersListPage = lazy(() => import('./features/orders/OrdersListPage').then((m) => ({ default: m.OrdersListPage })))
const OrderFormPage = lazy(() => import('./features/orders/OrderFormPage').then((m) => ({ default: m.OrderFormPage })))
const OrderDetailPage = lazy(() => import('./features/orders/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })))
const DeliveriesPage = lazy(() => import('./features/deliveries/DeliveriesPage').then((m) => ({ default: m.DeliveriesPage })))
const CustomersListPage = lazy(() => import('./features/customers/CustomersListPage').then((m) => ({ default: m.CustomersListPage })))
const CustomerDetailPage = lazy(() => import('./features/customers/CustomerDetailPage').then((m) => ({ default: m.CustomerDetailPage })))
const CustomerFormPage = lazy(() => import('./features/customers/CustomerFormPage').then((m) => ({ default: m.CustomerFormPage })))
const MorePage = lazy(() => import('./features/more/MorePage').then((m) => ({ default: m.MorePage })))
const CatalogPage = lazy(() => import('./features/catalog/CatalogPage').then((m) => ({ default: m.CatalogPage })))
const ProductFormPage = lazy(() => import('./features/catalog/ProductFormPage').then((m) => ({ default: m.ProductFormPage })))
const StatsPage = lazy(() => import('./features/stats/StatsPage').then((m) => ({ default: m.StatsPage })))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const BackupPage = lazy(() => import('./features/backup/BackupPage').then((m) => ({ default: m.BackupPage })))
const ExpensesPage = lazy(() => import('./features/expenses/ExpensesPage').then((m) => ({ default: m.ExpensesPage })))
const ExpenseFormPage = lazy(() => import('./features/expenses/ExpenseFormPage').then((m) => ({ default: m.ExpenseFormPage })))

function PageFallback() {
  return <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500 dark:text-slate-400">Chargement…</div>
}

function App() {
  useEffect(() => {
    getSettings()
  }, [])
  useBackgroundLock()
  useAutoBackup()

  return (
    <PinGate>
      <ThemeEffect />
      <Toaster />
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/commandes" element={<OrdersListPage />} />
            <Route path="/commandes/nouvelle" element={<OrderFormPage />} />
            <Route path="/commandes/:id" element={<OrderDetailPage />} />
            <Route path="/commandes/:id/modifier" element={<OrderFormPage />} />
            <Route path="/livraisons" element={<DeliveriesPage />} />
            <Route path="/clients" element={<CustomersListPage />} />
            <Route path="/clients/nouveau" element={<CustomerFormPage />} />
            <Route path="/clients/:id" element={<CustomerDetailPage />} />
            <Route path="/clients/:id/modifier" element={<CustomerFormPage />} />
            <Route path="/plus" element={<MorePage />} />
            <Route path="/plus/catalogue" element={<CatalogPage />} />
            <Route path="/plus/catalogue/nouveau" element={<ProductFormPage />} />
            <Route path="/plus/catalogue/:id" element={<ProductFormPage />} />
            <Route path="/plus/statistiques" element={<StatsPage />} />
            <Route path="/plus/reglages" element={<SettingsPage />} />
            <Route path="/plus/sauvegarde" element={<BackupPage />} />
            <Route path="/plus/depenses" element={<ExpensesPage />} />
            <Route path="/plus/depenses/nouvelle" element={<ExpenseFormPage />} />
            <Route path="/plus/depenses/:id" element={<ExpenseFormPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </PinGate>
  )
}

export default App
