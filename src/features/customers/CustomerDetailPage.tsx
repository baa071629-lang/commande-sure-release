import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { Badge, Button, Card, EmptyState } from '../../components/ui'
import { Avatar } from '../../components/Avatar'
import { db } from '../../db/schema'
import { listOrdersByCustomer } from '../../db/ordersRepo'
import { unarchiveCustomer } from '../../db/customersRepo'
import { computeCustomerStats } from '../../domain/customerStats'
import { outstandingAmount } from '../../domain/profitability'
import { formatMoney } from '../../domain/money'
import { DELIVERY_STATUS_LABELS, DELIVERY_STATUS_TONE } from '../../domain/labels'
import { useSettings } from '../../hooks/useSettings'

export function CustomerDetailPage() {
  const { id } = useParams()
  const settings = useSettings()
  const customer = useLiveQuery(() => (id ? db.customers.get(id) : undefined), [id])
  const orders = useLiveQuery(() => (id ? listOrdersByCustomer(id) : []), [id]) ?? []
  const stats = computeCustomerStats(orders)
  // Dette restante de ce client, groupée par devise (jamais additionnée). `outstandingAmount`
  // vaut déjà 0 pour les commandes closes : seules les vraies dettes restent ici.
  const debtEntries = useMemo(() => {
    const grouped = new Map<string, number>()
    for (const order of orders) {
      const owed = outstandingAmount(order)
      if (owed > 0) grouped.set(order.currencyCode, (grouped.get(order.currencyCode) ?? 0) + owed)
    }
    return [...grouped.entries()].map(([currencyCode, amount]) => ({ currencyCode, amount }))
  }, [orders])
  const debtOrderCount = useMemo(() => orders.filter((order) => outstandingAmount(order) > 0).length, [orders])

  if (customer === undefined) return null
  if (!customer) {
    return (
      <div className="pb-6">
        <PageHeader title="Client introuvable" back />
        <div className="p-4">
          <EmptyState title="Client introuvable" description="Ce client n'existe plus ou a été définitivement supprimé." />
        </div>
      </div>
    )
  }

  return (
    <div className="pb-6">
      <PageHeader
        title={customer.name}
        back
        action={
          <Link to={`/clients/${customer.id}/modifier`}>
            <Button variant="secondary" className="h-9 px-3">
              Modifier
            </Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-4 p-4">
        {customer.archived && (
          <Card className="flex items-center justify-between border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30">
            <p className="text-sm text-amber-800 dark:text-amber-300">Ce client est archivé.</p>
            <button
              type="button"
              onClick={() => unarchiveCustomer(customer.id)}
              className="text-sm font-semibold text-amber-800 underline dark:text-amber-300"
            >
              Désarchiver
            </button>
          </Card>
        )}
        <Card className="flex flex-col items-center gap-2 py-6 text-center">
          <Avatar name={customer.name} size="lg" />
          <p className="font-semibold text-slate-900 dark:text-white">{customer.name}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{customer.phone}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {[customer.neighborhood, customer.city].filter(Boolean).join(', ') || 'Localisation non renseignée'}
          </p>
          {customer.address && <p className="text-sm text-slate-500 dark:text-slate-400">{customer.address}</p>}
          {customer.notes && (
            <p className="mt-2 w-full rounded-lg bg-slate-50 p-2 text-left text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">{customer.notes}</p>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3">
          <Card>
            <p className="cs-eyebrow text-slate-500 dark:text-slate-400">Commandes</p>
            <p className="text-xl font-semibold text-slate-900 dark:text-white">{stats.totalOrders}</p>
          </Card>
          <Card>
            <p className="cs-eyebrow text-slate-500 dark:text-slate-400">Livrées</p>
            <p className="text-xl font-semibold text-emerald-600">{stats.deliveredOrders}</p>
          </Card>
          <Card>
            <p className="cs-eyebrow text-slate-500 dark:text-slate-400">Refusées</p>
            <p className="text-xl font-semibold text-red-600">{stats.refusedOrders}</p>
          </Card>
          <Card>
            <p className="cs-eyebrow text-slate-500 dark:text-slate-400">Total encaissé</p>
            {/* Grouped by currency — never summed across different currencies, see `computeCustomerStats`. */}
            {stats.totalSpentByCurrency.length === 0 ? (
              <p className="text-lg font-semibold text-slate-900 dark:text-white">{formatMoney(0, settings.currencyCode)}</p>
            ) : (
              stats.totalSpentByCurrency.map(({ currencyCode, amount }) => (
                <p key={currencyCode} className="text-lg font-semibold text-slate-900 dark:text-white">
                  {formatMoney(amount, currencyCode)}
                </p>
              ))
            )}
          </Card>
        </div>

        {debtEntries.length > 0 && (
          <Card className="border-red-100 bg-red-50 dark:border-red-900/40 dark:bg-red-950/30">
            <p className="cs-eyebrow text-red-600 dark:text-red-400">Dette restante</p>
            <p className="mt-1 text-lg font-semibold text-red-700 dark:text-red-300">
              {debtEntries.map(({ currencyCode, amount }) => formatMoney(amount, currencyCode)).join(' · ')}
            </p>
            <p className="mt-1 text-xs text-red-700 dark:text-red-300">
              Sur {debtOrderCount} commande{debtOrderCount > 1 ? 's' : ''} — ouvrez chaque fiche pour encaisser.
            </p>
          </Card>
        )}

        <h2 className="font-semibold text-slate-900 dark:text-white">Historique des commandes</h2>
        {orders.length === 0 && <EmptyState title="Aucune commande" description="Les commandes de ce client apparaîtront ici." />}
        <div className="flex flex-col gap-2">
          {orders.map((order) => (
            <Link key={order.id} to={`/commandes/${order.id}`}>
              <Card className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">Commande #{order.orderNumber}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{new Date(order.createdAt).toLocaleDateString('fr-FR')}</p>
                  {outstandingAmount(order) > 0 && (
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      Reste : {formatMoney(outstandingAmount(order), order.currencyCode)}
                    </p>
                  )}
                </div>
                <Badge tone={DELIVERY_STATUS_TONE[order.deliveryStatus]}>{DELIVERY_STATUS_LABELS[order.deliveryStatus]}</Badge>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
