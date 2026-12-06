import { Link } from 'react-router-dom'
import { PlusCircle, UserPlus, Package, BarChart3 } from 'lucide-react'

const actions = [
  { to: '/commandes/nouvelle', label: 'Commande', icon: PlusCircle, primary: true },
  { to: '/clients/nouveau', label: 'Client', icon: UserPlus, primary: false },
  { to: '/plus/catalogue', label: 'Catalogue', icon: Package, primary: false },
  { to: '/plus/statistiques', label: 'Stats', icon: BarChart3, primary: false },
]

/** One-tap shortcuts to the most common tasks — the "service grid" pattern used by mobile money apps, for speed. */
export function QuickActions() {
  return (
    <div className="grid grid-cols-4 gap-2.5">
      {actions.map(({ to, label, icon: Icon, primary }) => (
        <Link
          key={to}
          to={to}
          className="cs-qa flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border border-slate-100 bg-white p-3 text-center shadow-sm active:scale-95 dark:border-slate-800 dark:bg-slate-900"
        >
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-full ${
              primary
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Icon className="h-5 w-5" strokeWidth={2} />
          </span>
          <span className="cs-qa-label w-full truncate text-xs font-medium text-slate-600 dark:text-slate-300">{label}</span>
        </Link>
      ))}
    </div>
  )
}
