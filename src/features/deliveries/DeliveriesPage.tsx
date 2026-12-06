import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { Badge, Card, EmptyState } from '../../components/ui'
import { ScrollRow } from '../../components/ScrollRow'
import { listOrders } from '../../db/ordersRepo'
import { DELIVERY_STATUS_LABELS, DELIVERY_STATUS_TONE } from '../../domain/labels'
import { DELIVERY_STATUS_ORDER } from '../../domain/types'
import type { DeliveryStatus } from '../../domain/types'
import { isClosedForProjection } from '../../domain/profitability'

const ACTIVE_STATUSES: DeliveryStatus[] = ['new', 'awaiting_confirmation', 'confirmed', 'preparing', 'shipped', 'in_transit']

export function DeliveriesPage() {
  const orders = useLiveQuery(() => listOrders()) ?? []
  const [filter, setFilter] = useState<'active' | 'all' | DeliveryStatus>('active')

  // Same as the Orders list: a status chip that no longer has any order must not leave the screen
  // stuck on an empty list. 'active' is intentionally kept — an empty active pipeline is meaningful.
  useEffect(() => {
    if (filter !== 'all' && filter !== 'active' && !orders.some((order) => order.deliveryStatus === filter)) setFilter('all')
  }, [orders, filter])

  const counts = useMemo(() => {
    const map = new Map<DeliveryStatus, number>()
    for (const order of orders) map.set(order.deliveryStatus, (map.get(order.deliveryStatus) ?? 0) + 1)
    return map
  }, [orders])

  // Only show filter chips for statuses that actually have orders — an empty chip filtering to nothing isn't useful.
  const statusesWithOrders = DELIVERY_STATUS_ORDER.filter((status) => (counts.get(status) ?? 0) > 0)

  const visibleOrders = orders.filter((order) => {
    if (filter === 'all') return true
    // Confirmed real bug fixed: a declined confirmation used to stay listed among "En cours"
    // deliveries just because `deliveryStatus` hadn't moved yet — the two fields are set
    // independently (see `OrderDetailPage.tsx`), so an order the customer already declined must not
    // look like it's still progressing. `isClosedForProjection` is the same central helper the
    // dashboard/stats already use for this exact exclusion.
    if (filter === 'active') return ACTIVE_STATUSES.includes(order.deliveryStatus) && !isClosedForProjection(order)
    return order.deliveryStatus === filter
  })

  return (
    <div className="pb-6">
      <PageHeader title="Livraisons" />
      <div className="flex flex-col gap-4 p-4">
        <ScrollRow>
          <Chip active={filter === 'active'} onClick={() => setFilter('active')}>
            En cours
          </Chip>
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>
            Toutes ({orders.length})
          </Chip>
          {statusesWithOrders.map((status) => (
            <Chip key={status} active={filter === status} onClick={() => setFilter(status)}>
              {DELIVERY_STATUS_LABELS[status]} ({counts.get(status)})
            </Chip>
          ))}
        </ScrollRow>

        {visibleOrders.length === 0 && (
          <EmptyState title="Aucune livraison" description="Les commandes correspondant à ce filtre apparaîtront ici." />
        )}

        {visibleOrders.map((order) => {
          const isDeclined = order.confirmationStatus === 'declined'
          // A customer declining confirmation while the delivery itself is still being actively
          // processed is a real inconsistency worth flagging — the seller may be about to ship (or
          // keep paying a courier for) an order that will never actually be accepted.
          const hasInconsistentConfirmation = isDeclined && ACTIVE_STATUSES.includes(order.deliveryStatus)
          return (
            <Link key={order.id} to={`/commandes/${order.id}`}>
              <Card className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900 dark:text-white">#{order.orderNumber} · {order.customerSnapshot.name}</p>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isDeclined && <Badge tone="red">Confirmation refusée</Badge>}
                    <Badge tone={DELIVERY_STATUS_TONE[order.deliveryStatus]}>{DELIVERY_STATUS_LABELS[order.deliveryStatus]}</Badge>
                  </div>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {[order.customerSnapshot.neighborhood, order.customerSnapshot.city].filter(Boolean).join(', ') || 'Adresse non renseignée'}
                  {order.courier ? ` · ${order.courier}` : ''}
                </p>
                {hasInconsistentConfirmation && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Le client a refusé de confirmer cette commande, mais sa livraison est toujours en cours — vérifiez son statut.
                  </p>
                )}
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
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
