import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, EmptyState, Input } from '../../components/ui'
import { Avatar } from '../../components/Avatar'
import { Plus, Search } from 'lucide-react'
import { listCustomers } from '../../db/customersRepo'
import { listOrders } from '../../db/ordersRepo'
import { outstandingAmount } from '../../domain/profitability'
import { formatMoney } from '../../domain/money'

export function CustomersListPage() {
  const [query, setQuery] = useState('')
  // Confirmed real performance issue fixed: this used to re-query IndexedDB (searchCustomers) on
  // EVERY keystroke via `[query]` in the live-query dependency array — on a slower device, that
  // means an async round trip (and a visible flicker while it resolves) per character typed. The
  // customer list changes far less often than the search box is typed into, so it's loaded once
  // and filtered in memory instead, exactly like `OrdersListPage` already does for its own search.
  const allCustomers = useLiveQuery(() => listCustomers()) ?? []
  const [filter, setFilter] = useState<'all' | 'debt'>('all')
  // Dette restante par client (commandes closes exclues — `outstandingAmount` vaut déjà 0 pour
  // elles), groupée par devise comme les autres totaux : on n'additionne jamais deux devises.
  const allOrders = useLiveQuery(() => listOrders()) ?? []
  const debtByCustomer = useMemo(() => {
    const map = new Map<string, Array<{ currencyCode: string; amount: number }>>()
    const grouped = new Map<string, Map<string, number>>()
    for (const order of allOrders) {
      if (!order.customerId) continue
      const owed = outstandingAmount(order)
      if (owed <= 0) continue
      let perCurrency = grouped.get(order.customerId)
      if (!perCurrency) {
        perCurrency = new Map()
        grouped.set(order.customerId, perCurrency)
      }
      perCurrency.set(order.currencyCode, (perCurrency.get(order.currencyCode) ?? 0) + owed)
    }
    for (const [customerId, perCurrency] of grouped) {
      map.set(
        customerId,
        [...perCurrency.entries()].map(([currencyCode, amount]) => ({ currencyCode, amount })),
      )
    }
    return map
  }, [allOrders])
  const debtTotals = useMemo(() => {
    const grouped = new Map<string, number>()
    for (const entries of debtByCustomer.values()) {
      for (const { currencyCode, amount } of entries) {
        grouped.set(currencyCode, (grouped.get(currencyCode) ?? 0) + amount)
      }
    }
    return [...grouped.entries()].map(([currencyCode, amount]) => ({ currencyCode, amount }))
  }, [debtByCustomer])
  const lowerQuery = query.trim().toLowerCase()
  const customers = allCustomers.filter(
    (customer) =>
      (filter === 'all' || debtByCustomer.has(customer.id)) &&
      (!lowerQuery || customer.name.toLowerCase().includes(lowerQuery) || customer.phone.includes(lowerQuery)),
  )

  return (
    <div className="pb-6">
      <PageHeader
        title="Clients"
        action={
          <Link to="/clients/nouveau">
            <Button className="h-9 px-3">
              <Plus className="h-4 w-4" /> Client
            </Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-3 p-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
              filter === 'all' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            Tous
          </button>
          <button
            type="button"
            onClick={() => setFilter('debt')}
            className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
              filter === 'debt' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            En dette{debtByCustomer.size > 0 ? ` (${debtByCustomer.size})` : ''}
          </button>
        </div>
        {debtTotals.length > 0 && (
          <Card className="border-red-100 bg-red-50/60 dark:border-red-900/40 dark:bg-red-950/20">
            <p className="cs-eyebrow text-red-600 dark:text-red-400">Dettes clients à encaisser</p>
            <p className="mt-1 text-sm font-semibold text-red-700 dark:text-red-300">
              {debtByCustomer.size} client{debtByCustomer.size > 1 ? 's' : ''} ·{' '}
              {debtTotals.map(({ currencyCode, amount }) => formatMoney(amount, currencyCode)).join(' · ')}
            </p>
          </Card>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un client..." className="pl-9" />
        </div>

        {customers.length === 0 &&
          (lowerQuery || filter === 'debt' ? (
            <EmptyState
              title={filter === 'debt' && !lowerQuery ? 'Aucune dette' : 'Aucun résultat'}
              description={
                filter === 'debt' && !lowerQuery
                  ? "Personne ne doit d'argent — les impayés apparaîtront ici."
                  : `Aucun client ne correspond à « ${query.trim()} ».`
              }
            />
          ) : (
            <EmptyState
              title="Aucun client"
              description="Les clients ajoutés ici, ou créés automatiquement depuis une commande, apparaîtront ici."
            />
          ))}

        {customers.map((customer) => (
          <Link key={customer.id} to={`/clients/${customer.id}`}>
            <Card className="flex items-center gap-3">
              <Avatar name={customer.name} />
              <div className="flex min-w-0 flex-1 items-center justify-between">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-white">{customer.name}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">{customer.phone}</p>
                  {debtByCustomer.get(customer.id) && (
                    <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                      Dette : {debtByCustomer.get(customer.id)!.map(({ currencyCode, amount }) => formatMoney(amount, currencyCode)).join(' · ')}
                    </p>
                  )}
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">{customer.city}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
