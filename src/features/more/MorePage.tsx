import { Link } from 'react-router-dom'
import { Package, BarChart3, Settings, DownloadCloud, ChevronRight, Receipt } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Card } from '../../components/ui'
import { useSettings } from '../../hooks/useSettings'

const links = [
  { to: '/plus/catalogue', label: 'Catalogue produits', description: 'Gérer vos produits et leurs prix', icon: Package },
  { to: '/plus/depenses', label: 'Dépenses', description: 'Transport, publicité, communication...', icon: Receipt },
  { to: '/plus/statistiques', label: 'Statistiques', description: 'Performance des ventes et livraisons', icon: BarChart3 },
  { to: '/plus/reglages', label: 'Réglages', description: 'Pays, devise, moyens de paiement, thème', icon: Settings },
  { to: '/plus/sauvegarde', label: 'Sauvegarde & export', description: 'Backup, export CSV, rapports PDF', icon: DownloadCloud },
]

export function MorePage() {
  const settings = useSettings()
  return (
    <div className="pb-6">
      <PageHeader title={settings.businessName || 'Commande Sûre'} />
      <div className="flex flex-col gap-3 p-4">
        {links.map((link) => (
          <Link key={link.to} to={link.to}>
            <Card className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <link.icon className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <div className="flex-1">
                <p className="font-semibold text-slate-900 dark:text-white">{link.label}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">{link.description}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-slate-300 dark:text-slate-600" />
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
