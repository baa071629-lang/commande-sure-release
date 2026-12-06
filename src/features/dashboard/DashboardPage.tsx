import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Clock, CheckCircle2, PackageCheck, XCircle, RotateCcw, ShoppingBag, Truck, Ban, AlertTriangle, UserX } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Amount, Card, InfoHint, Select } from '../../components/ui'
import { cn } from '../../lib/utils'
import { DonutChart, TrendChart } from '../../components/charts'
import { QuickActions } from '../../components/QuickActions'
import { listOrders } from '../../db/ordersRepo'
import { listExpenses } from '../../db/expensesRepo'
import { summarize, actualCashFlowInRange, isDeclinedWithoutOutcome } from '../../domain/profitability'
import { formatMoney, splitByCurrency } from '../../domain/money'
import { buildDailySeries } from '../../domain/dashboardSeries'
import { DATE_RANGE_LABELS, rangeStart, type DateRangePreset } from '../../domain/dateRanges'
import { useSettings } from '../../hooks/useSettings'

export function DashboardPage() {
  const settings = useSettings()
  const allOrders = useLiveQuery(() => listOrders()) ?? []
  const [preset, setPreset] = useState<DateRangePreset>('30d')

  const start = rangeStart(preset)
  const { matching: currencyOrders, otherCurrencyCount } = useMemo(
    () => splitByCurrency(allOrders, settings.currencyCode),
    [allOrders, settings.currencyCode],
  )

  // Order-level statistics (counts, pipeline revenue, A/B margin indicators) are scoped by when
  // the order was CREATED — that is what "orders from this period" means.
  const ordersInRange = useMemo(() => currencyOrders.filter((order) => order.createdAt >= start), [currencyOrders, start])
  const summary = useMemo(() => summarize(ordersInRange), [ordersInRange])

  // Cash-flow statistics (indicator C) use each TRANSACTION's own date and scan every order
  // (not just those created in range), so a payment made in this period for an older order is
  // never missed, and a payment made outside this period is never counted inside it.
  const series = useMemo(() => buildDailySeries(currencyOrders, start), [currencyOrders, start])
  // Totaux affichés au-dessus de la courbe : pure présentation (sommes des points déjà calculés
  // par le domaine), pour que le bloc reste lisible même avec un seul jour d'activité.
  const trendTotals = useMemo(
    () => ({
      revenue: series.reduce((sum, point) => sum + point.revenue, 0),
      received: series.reduce((sum, point) => sum + point.received, 0),
    }),
    [series],
  )
  const singleDayLabel =
    series.length === 1
      ? new Date(`${series[0].date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
      : null

  const allExpenses = useLiveQuery(() => listExpenses()) ?? []
  const expensesInRange = useMemo(() => allExpenses.filter((expense) => expense.date >= start), [allExpenses, start])
  const { matching: expenses } = useMemo(
    () => splitByCurrency(expensesInRange, settings.currencyCode),
    [expensesInRange, settings.currencyCode],
  )
  /** C. ACTUAL CASH FLOW: one domain call, not a formula duplicated in the UI. Dates come from each transaction/expense itself. */
  const cashFlow = useMemo(() => actualCashFlowInRange(currencyOrders, expenses, start), [currencyOrders, expenses, start])

  const counts = useMemo(() => {
    // Confirmed real bug fixed: a declined-confirmation order used to keep counting as a normal
    // "pending"/"confirmed"/"en livraison" order merely because its deliveryStatus hadn't moved —
    // it now gets its own distinct count instead, everywhere the delivery outcome doesn't already
    // give it one (delivered/refused/returned/cancelled already have their own clear meaning). See
    // `isDeclinedWithoutOutcome` — shared with `computeRates` in `statistics.ts` so both pages agree.
    const pending = ordersInRange.filter(
      (o) => (o.deliveryStatus === 'new' || o.deliveryStatus === 'awaiting_confirmation') && !isDeclinedWithoutOutcome(o),
    ).length
    const confirmed = ordersInRange.filter(
      (o) => (o.deliveryStatus === 'confirmed' || o.deliveryStatus === 'preparing') && !isDeclinedWithoutOutcome(o),
    ).length
    const shipping = ordersInRange.filter(
      (o) => (o.deliveryStatus === 'shipped' || o.deliveryStatus === 'in_transit') && !isDeclinedWithoutOutcome(o),
    ).length
    const delivered = ordersInRange.filter((o) => o.deliveryStatus === 'delivered').length
    const refused = ordersInRange.filter((o) => o.deliveryStatus === 'refused').length
    const returned = ordersInRange.filter((o) => o.deliveryStatus === 'returned').length
    const cancelled = ordersInRange.filter((o) => o.deliveryStatus === 'cancelled').length
    const declined = ordersInRange.filter(isDeclinedWithoutOutcome).length
    return { total: ordersInRange.length, pending, confirmed, shipping, delivered, refused, returned, cancelled, declined }
  }, [ordersInRange])

  return (
    <div className="pb-6">
      <PageHeader
        title={settings.businessName || 'Tableau de bord'}
        action={
          <Select value={preset} onChange={(event) => setPreset(event.target.value as DateRangePreset)} className="h-9 w-auto px-2 text-xs">
            {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => (
              <option key={key} value={key}>
                {DATE_RANGE_LABELS[key]}
              </option>
            ))}
          </Select>
        }
      />

      <div className="flex flex-col gap-4 p-4">
        <QuickActions />

        {otherCurrencyCount > 0 && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            {otherCurrencyCount} commande{otherCurrencyCount > 1 ? 's' : ''} dans une autre devise ne {otherCurrencyCount > 1 ? 'sont' : 'est'} pas
            incluse{otherCurrencyCount > 1 ? 's' : ''} dans ces totaux (devise différente de celle configurée actuellement).
          </p>
        )}

        <div className="cs-hero rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-slate-900 p-5 text-white shadow-lg shadow-emerald-900/30 ring-1 ring-black/5 dark:ring-white/10">
          <p className="text-xs font-medium text-slate-300">Bénéfice sur les commandes livrées</p>
          <p className="mt-1 text-3xl font-bold tracking-tight">{formatMoney(summary.realizedSalesMargin, settings.currencyCode)}</p>
          <InfoHint
            short="D'où vient ce chiffre ?"
            detail="Uniquement les commandes déjà livrées au client — pas celles encore en attente, ni les refus/retours."
          />
          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-300">
            <span>Ventes livrées (montant total)</span>
            <span className="font-semibold text-white">{formatMoney(summary.revenueDelivered, settings.currencyCode)}</span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-300">
            <span>Ventes en cours (si tout se passe bien)</span>
            <span className="font-semibold text-white">{formatMoney(summary.revenueProjected, settings.currencyCode)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card className="flex flex-col gap-0.5">
            <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Reste à encaisser</span>
            <Amount amount={summary.outstanding} currencyCode={settings.currencyCode} size="lg" />
          </Card>
          <Card className="flex flex-col gap-0.5">
            <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Profit net estimé</span>
            <Amount amount={summary.expectedProfit} currencyCode={settings.currencyCode} size="lg" tone="positive" />
          </Card>
        </div>

        <Card className="flex flex-col divide-y divide-slate-100 py-1 dark:divide-slate-800">
          <h2 className="px-1 pb-1 pt-2 text-sm font-semibold text-slate-900 dark:text-white">Aperçu des commandes</h2>
          <div className="px-1 py-3">
            <DonutChart
              centerValue={String(counts.total)}
              centerLabel="commandes"
              segments={[
                { label: 'En attente', value: counts.pending, color: '#94a3b8' },
                { label: 'Confirmées', value: counts.confirmed, color: '#3b82f6' },
                { label: 'En livraison', value: counts.shipping, color: '#0ea5e9' },
                { label: 'Livrées', value: counts.delivered, color: '#059669' },
                { label: 'Refusées', value: counts.refused, color: '#ef4444' },
                { label: 'Retournées', value: counts.returned, color: '#f97316' },
                { label: 'Annulées', value: counts.cancelled, color: '#cbd5e1' },
              ]}
            />
          </div>
          <StatRow icon={ShoppingBag} label="Commandes" value={counts.total} />
          <StatRow icon={Clock} label="En attente" value={counts.pending} tone={counts.pending > 0 ? 'text-amber-600 dark:text-amber-400' : undefined} />
          <StatRow icon={CheckCircle2} label="Confirmées" value={counts.confirmed} />
          <StatRow icon={Truck} label="En livraison" value={counts.shipping} />
          <StatRow icon={PackageCheck} label="Livrées" value={counts.delivered} tone="text-emerald-600 dark:text-emerald-400" />
          <StatRow icon={XCircle} label="Refusées" value={counts.refused} tone={counts.refused > 0 ? 'text-red-600 dark:text-red-400' : undefined} />
          <StatRow icon={RotateCcw} label="Retournées" value={counts.returned} tone={counts.returned > 0 ? 'text-red-600 dark:text-red-400' : undefined} />
          <StatRow icon={Ban} label="Annulées" value={counts.cancelled} />
          {counts.declined > 0 && (
            <StatRow icon={UserX} label="Confirmation refusée" value={counts.declined} tone="text-amber-600 dark:text-amber-400" />
          )}
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Argent réellement reçu et dépensé</h2>
          <InfoHint
            short="Quelles dates comptent ?"
            detail="Chaque paiement et dépense compte à la date où il a vraiment eu lieu — pas à la date de création de la commande."
          />
          <div className="mt-1 grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Reçu</span>
              <Amount amount={cashFlow.received} currencyCode={settings.currencyCode} size="sm" tone="positive" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Remboursé</span>
              <Amount amount={cashFlow.refunded} currencyCode={settings.currencyCode} size="sm" tone="negative" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Dépenses générales</span>
              <Amount amount={cashFlow.expensesPaid} currencyCode={settings.currencyCode} size="sm" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Solde après dépenses</span>
              <Amount amount={cashFlow.net} currencyCode={settings.currencyCode} size="sm" tone={cashFlow.net >= 0 ? 'positive' : 'negative'} />
            </div>
          </div>
          <InfoHint
            short="Bénéfice ou pas ?"
            detail="Ce n'est pas un profit net : le coût des marchandises vendues et les frais propres à chaque commande (emballage, livraison, publicité) n'en sont pas déduits ici — voir « Profit net estimé » ci-dessus pour un calcul qui les inclut."
          />
        </Card>

        {summary.overpayment > 0 && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Trop-perçu sur une ou plusieurs commandes</p>
                <p className="mt-1 text-lg font-semibold text-amber-800 dark:text-amber-300">{formatMoney(summary.overpayment, settings.currencyCode)}</p>
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                  Des clients ont payé plus que le total de leur commande. Vérifiez s'il faut rembourser ce trop-perçu.
                </p>
              </div>
            </div>
          </Card>
        )}

        {summary.deliveryLossConfirmed > 0 && (
          <Card className="border-red-100 bg-red-50 dark:border-red-900/40 dark:bg-red-950/30">
            <p className="text-xs font-medium text-red-600 dark:text-red-400">Pertes confirmées liées aux échecs de livraison (refus / retours)</p>
            <p className="mt-1 text-lg font-semibold text-red-700 dark:text-red-400">{formatMoney(summary.deliveryLossConfirmed, settings.currencyCode)}</p>
          </Card>
        )}

        {summary.ordersNeedingClarification > 0 && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="text-sm text-amber-800 dark:text-amber-300">
                {summary.ordersNeedingClarification} commande{summary.ordersNeedingClarification > 1 ? 's' : ''} refusée
                {summary.ordersNeedingClarification > 1 ? 's' : ''}/retournée{summary.ordersNeedingClarification > 1 ? 's' : ''} n'indique
                {summary.ordersNeedingClarification > 1 ? 'nt' : ''} pas encore ce qu'est devenu le produit. Précisez-le sur chaque
                commande pour connaître la perte exacte.
              </p>
            </div>
          </Card>
        )}

        {summary.recoveredInventoryValue > 0 && (
          <Card className="border-emerald-100 bg-emerald-50 dark:border-emerald-900/40 dark:bg-emerald-950/30">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Valeur de stock récupéré (confirmé revendable)</p>
            <p className="mt-1 text-lg font-semibold text-emerald-700 dark:text-emerald-400">
              {formatMoney(summary.recoveredInventoryValue, settings.currencyCode)}
            </p>
            <p className="mt-1 text-xs text-emerald-700/80 dark:text-emerald-400/80">
              Ces produits n'ont pas été comptés comme une perte — ils restent une valeur de stock indicative tant qu'ils ne sont pas revendus.
            </p>
          </Card>
        )}

        <Card>
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Ventes vs encaissé</h2>
            <div className="flex gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-400" /> Ventes</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-600" /> Encaissé</span>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Commandes créées vs argent vraiment reçu, jour par jour.</p>
          {series.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Aucune donnée pour cette période.</p>
          ) : (
            <>
              <div className="mt-2 grid grid-cols-2 gap-3 border-y border-slate-100 py-2 dark:border-slate-800">
                <div className="flex flex-col gap-0.5">
                  <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Ventes · période</span>
                  <Amount amount={trendTotals.revenue} currencyCode={settings.currencyCode} size="sm" />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Encaissé · période</span>
                  <Amount amount={trendTotals.received} currencyCode={settings.currencyCode} size="sm" tone="positive" />
                </div>
              </div>
              {series.length === 1 ? (
                <>
                  <div className="mt-2 flex flex-col gap-1.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                    <p className="cs-eyebrow text-slate-500 dark:text-slate-400">{singleDayLabel}</p>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-2 w-2 rounded-full bg-slate-400" /> Ventes ce jour-là
                      </span>
                      <Amount amount={series[0].revenue} currencyCode={settings.currencyCode} size="sm" />
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                        <span className="h-2 w-2 rounded-full bg-emerald-600" /> Encaissé ce jour-là
                      </span>
                      <Amount amount={series[0].received} currencyCode={settings.currencyCode} size="sm" tone="positive" />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Un seul jour avec de l'activité sur cette période — la courbe apparaîtra quand il y aura plusieurs jours.
                  </p>
                </>
              ) : (
                <>
                  <TrendChart
                    points={series.map((point) => ({ label: point.date, values: [point.revenue, point.received] }))}
                    colors={['#cbd5e1', '#059669']}
                    formatValue={(value) => formatMoney(value, settings.currencyCode)}
                  />
                  <InfoHint
                    short="Comment lire cette courbe ?"
                    detail="Gris = commandes créées ce jour-là (pas encore payées). Vert = argent vraiment reçu ce jour-là, même pour une commande plus ancienne. Si le vert reste sous le gris, il reste de l'argent à encaisser."
                  />
                </>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  )
}

// Each row keeps the DOM order [icon, value, label] — the value element must stay the label's
// `previousElementSibling` (relied on by DashboardPage.test.tsx) — while `order-*` utilities
// reflow the visual layout to icon → label → value.
function StatRow({
  icon: Icon,
  label,
  value,
  tone = 'text-slate-700 dark:text-slate-200',
}: {
  icon: typeof ShoppingBag
  label: string
  value: number
  tone?: string
}) {
  return (
    <div className="flex items-center gap-3 px-1 py-2.5">
      <Icon className={cn('order-1 h-4 w-4 shrink-0', tone)} strokeWidth={2} />
      <p className={cn('order-3 ml-auto text-sm font-semibold tabular-nums', tone)}>{value}</p>
      <p className="order-2 text-sm text-slate-600 dark:text-slate-300">{label}</p>
    </div>
  )
}
