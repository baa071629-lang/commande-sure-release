import { NavLink, Outlet } from 'react-router-dom'
import { LayoutDashboard, ShoppingBag, Truck, Users, Settings2 } from 'lucide-react'

const tabs = [
  { to: '/', label: 'Accueil', icon: LayoutDashboard, end: true },
  { to: '/commandes', label: 'Commandes', icon: ShoppingBag },
  { to: '/livraisons', label: 'Livraisons', icon: Truck },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/plus', label: 'Gestion', icon: Settings2 },
]

export function AppLayout() {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50 dark:bg-slate-950">
      <main className="flex-1 overflow-y-auto pb-20">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-lg items-stretch justify-around">
          {tabs.map(({ to, label, icon: TabIcon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium transition-colors duration-[var(--duration-sm)] ease-[ease] active:scale-95 ${
                  isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`absolute top-0 h-0.5 rounded-full bg-emerald-600 transition-[width,opacity] duration-[var(--duration-md)] ease-[var(--ease-in-out)] dark:bg-emerald-400 ${
                      isActive ? 'w-8 opacity-100' : 'w-0 opacity-0'
                    }`}
                  />
                  <TabIcon className="h-5 w-5 transition-[stroke-width] duration-[var(--duration-sm)]" strokeWidth={isActive ? 2.25 : 1.75} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
