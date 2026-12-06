import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { Badge, Button, Card, EmptyState, Input } from '../../components/ui'
import { ScrollRow } from '../../components/ScrollRow'
import { Plus, Search } from 'lucide-react'
import { listOrders } from '../../db/ordersRepo'
import { formatMoney } from '../../domain/money'
import { orderTotal } from '../../domain/profitability'
import { DELIVERY_STATUS_LABELS, DELIVERY_STATUS_TONE, orderSourceLabel } from '../../domain/labels'
import { DELIVERY_STATUS_ORDER } from '../../domain/types'

export function OrdersListPage() {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const orders = useLiveQuery(() => listOrders()) ?? []

  // A filter chip disappears when its last order is deleted/archived or a backup is restored.
  // Without this, the old filter stays active and the screen shows "Aucune commande" forever.
  useEffect(() => {
    if (statusFilter !== 'all' && !orders.some((order) => order.deliveryStatus === statusFilter)) setStatusFilter('all')
  }, [orders, statusFilter])

  const statusesWithOrders = DELIVERY_STATUS_ORDER.filter((status) => orders.some((order) => order.deliveryStatus === status))

  const filtered = orders.filter((order) => {
    if (statusFilter !== 'all' && order.deliveryStatus !== statusFilter) return false
    if (!query.trim()) return true
    const lower = query.toLowerCase()
    return (
      order.customerSnapshot.name.toLowerCase().includes(lower) ||
      order.customerSnapshot.phone.includes(lower) ||
      String(order.orderNumber).includes(lower)
    )
  })

  return (
    <div className="pb-6">
      <PageHeader
        title="Commandes"
        action={
          <div className="flex items-center gap-2">
            <Link to="/commandes/nouvelle" state={{ express: true }}>
              <Button variant="secondary" className="h-9 px-3">
                Express
              </Button>
            </Link>
            <Link to="/commandes/nouvelle">
              <Button className="h-9 px-3">
                <Plus className="h-4 w-4" /> Commande
              </Button>
            </Link>
          </div>
        }
      />
      <div className="flex flex-col gap-3 p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Client, téléphone ou n° de commande..." className="pl-9" />
        </div>

        <ScrollRow>
          <FilterChip active={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
            Tous
          </FilterChip>
          {statusesWithOrders.map((status) => (
            <FilterChip key={status} active={statusFilter === status} onClick={() => setStatusFilter(status)}>
              {DELIVERY_STATUS_LABELS[status]}
            </FilterChip>
          ))}
        </ScrollRow>

        {filtered.length === 0 && (
          <EmptyState
            title="Aucune commande"
            description="Créez votre première commande pour commencer à suivre vos ventes."
            action={
              <Link to="/commandes/nouvelle">
                <Button>Créer une commande</Button>
              </Link>
            }
          />
        )}

        {filtered.map((order) => (
          <Link key={order.id} to={`/commandes/${order.id}`}>
            <Card className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-900 dark:text-white">#{order.orderNumber} · {order.customerSnapshot.name}</p>
                <Badge tone={DELIVERY_STATUS_TONE[order.deliveryStatus]}>{DELIVERY_STATUS_LABELS[order.deliveryStatus]}</Badge>
              </div>
              <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                <span>{orderSourceLabel(order.source)} · {new Date(order.createdAt).toLocaleDateString('fr-FR')}</span>
                <span className="font-medium text-slate-900 dark:text-white">{formatMoney(orderTotal(order), order.currencyCode)}</span>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
        active ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300'
      }`}
    >
      {children}
    </button>
  )
}
