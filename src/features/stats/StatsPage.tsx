import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader } from '../../components/PageHeader'
import { Amount, Card, InfoHint, Select } from '../../components/ui'
import { MeterRow } from '../../components/charts'
import { listOrders } from '../../db/ordersRepo'
import { formatMoney, splitByCurrency } from '../../domain/money'
import { areaProfitability, averageOrderValue, averageReturnCost, computeRates, productProfitability, sourceRevenue } from '../../domain/statistics'
import { orderSourceLabel } from '../../domain/labels'
import { DATE_RANGE_LABELS, rangeStart, type DateRangePreset } from '../../domain/dateRanges'
import { useSettings } from '../../hooks/useSettings'

function Percent({ value }: { value: number }) {
  return <>{(value * 100).toFixed(0)}%</>
}

export function StatsPage() {
  const settings = useSettings()
  const allOrders = useLiveQuery(() => listOrders()) ?? []
  const [preset, setPreset] = useState<DateRangePreset>('30d')
  const start = rangeStart(preset)
  const inRange = useMemo(() => allOrders.filter((order) => order.createdAt >= start), [allOrders, start])
  const { matching: orders, otherCurrencyCount } = useMemo(
    () => splitByCurrency(inRange, settings.currencyCode),
    [inRange, settings.currencyCode],
  )

  const rates = useMemo(() => computeRates(orders), [orders])
  const products = useMemo(() => productProfitability(orders), [orders])
  const areas = useMemo(() => areaProfitability(orders), [orders])
  const sources = useMemo(() => sourceRevenue(orders), [orders])
  const avgReturnCost = useMemo(() => averageReturnCost(orders), [orders])
  const avgOrderValue = useMemo(() => averageOrderValue(orders), [orders])
  // `averageReturnCost` returns a plain 0 both when there's genuinely no loss AND when there's no
  // failure to measure at all — those are different facts and must say different things.
  const failedCount = useMemo(() => orders.filter((o) => o.deliveryStatus === 'refused' || o.deliveryStatus === 'returned').length, [orders])

  const bestProducts = products.slice(0, 5)
  const worstProducts = [...products].reverse().slice(0, 5)
  // Bar lengths are purely visual proportions of the already-computed figures — the ranking
  // itself and every amount stay exactly as the domain functions returned them.
  const maxProductProfit = products.length > 0 ? Math.max(0.0001, ...products.map((product) => product.profit)) : 1
  const maxAreaProfit = areas.length > 0 ? Math.max(0.0001, ...areas.map((area) => area.profit)) : 1
  const maxSourceRevenue = sources.length > 0 ? Math.max(0.0001, ...sources.map((source) => source.revenue)) : 1
  // Showing "most" and "least" profitable as two separate rankings of the exact same single
  // product is not a comparison — it's the same number twice, presented as if it meant something.
  const showProductComparison = products.length >= 2

  return (
    <div className="pb-6">
      <PageHeader
        title="Statistiques"
        back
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
      <div className="flex flex-col gap-3 p-4">
        {otherCurrencyCount > 0 && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            {otherCurrencyCount} commande{otherCurrencyCount > 1 ? 's' : ''} dans une autre devise exclue{otherCurrencyCount > 1 ? 's' : ''} de ces
            statistiques.
          </p>
        )}

        {rates.resolvedCount === 0 ? (
          <Card>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Taux de réussite pas encore disponibles : aucune commande n'a atteint un statut final sur cette période
              {rates.unresolvedCount > 0 && ` (${rates.unresolvedCount} encore en cours)`}.
            </p>
          </Card>
        ) : (
          <Card className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <RateCell value={rates.deliveredRate} label="Livrées" tone="text-emerald-600 dark:text-emerald-400" />
              <RateCell value={rates.refusedRate} label="Refusées" tone="text-red-600 dark:text-red-400" />
              <RateCell value={rates.returnedRate} label="Retournées" tone="text-red-600 dark:text-red-400" />
              <RateCell value={rates.cancelledRate} label="Annulées" tone="text-slate-600 dark:text-slate-300" />
              <RateCell value={rates.declinedRate} label="Confirm. refusée" tone="text-amber-600 dark:text-amber-400" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sur {rates.resolvedCount} commande{rates.resolvedCount > 1 ? 's' : ''} résolue{rates.resolvedCount > 1 ? 's' : ''}
              {rates.unresolvedCount > 0 && ` · ${rates.unresolvedCount} encore en cours`}.
            </p>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Card className="flex flex-col gap-0.5">
            <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Panier moyen</span>
            <Amount amount={avgOrderValue} currencyCode={settings.currencyCode} size="lg" />
          </Card>
          <Card className="flex flex-col gap-0.5">
            <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Coût moyen d'un échec</span>
            {failedCount === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Aucun échec enregistré sur cette période.</p>
            ) : (
              <Amount amount={avgReturnCost} currencyCode={settings.currencyCode} size="lg" tone="negative" />
            )}
          </Card>
        </div>

        {showProductComparison ? (
          <>
            <Card className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Produits les plus rentables</h2>
              <InfoHint
                short="Comment ce montant est calculé"
                detail="Bénéfice estimé : frais de livraison/emballage/pub répartis entre les produits de chaque commande. « Réel » = seulement les commandes déjà livrées, plus fiable mais pas encore calculable tant qu'aucune commande du produit n'a été livrée."
              />
              {bestProducts.map((product) => (
                <RankRow key={product.key} label={product.key} value={product.profit} realizedMargin={product.realizedMargin} currencyCode={settings.currencyCode} fraction={product.profit / maxProductProfit} />
              ))}
            </Card>

            <Card className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Produits les moins rentables</h2>
              {worstProducts.map((product) => (
                <RankRow key={product.key} label={product.key} value={product.profit} realizedMargin={product.realizedMargin} currencyCode={settings.currencyCode} fraction={product.profit / maxProductProfit} />
              ))}
            </Card>
          </>
        ) : (
          <Card className="flex flex-col gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Rentabilité par produit</h2>
            {products.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Pas encore de données.</p>
            ) : (
              <>
                <p className="text-xs text-slate-500 dark:text-slate-400">Un seul produit avec des données disponibles.</p>
                <RankRow label={products[0].key} value={products[0].profit} realizedMargin={products[0].realizedMargin} currencyCode={settings.currencyCode} fraction={products[0].profit / maxProductProfit} />
              </>
            )}
          </Card>
        )}

        <Card className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Zones les plus rentables</h2>
          {areas.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Pas encore de données.</p>
          ) : (
            <>
              {areas.length === 1 && <p className="text-xs text-slate-500 dark:text-slate-400">Une seule zone avec des données disponibles.</p>}
              {areas.slice(0, 5).map((area) => (
                <RankRow key={area.key} label={area.key} value={area.profit} realizedMargin={area.realizedMargin} currencyCode={settings.currencyCode} fraction={area.profit / maxAreaProfit} />
              ))}
            </>
          )}
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Sources générant le plus de revenu</h2>
          {sources.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">Pas encore de données.</p>
          ) : (
            <>
              {sources.length === 1 && <p className="text-xs text-slate-500 dark:text-slate-400">Une seule source avec des données disponibles.</p>}
              {sources.map((source) => (
                <RankRow
                  key={source.key}
                  label={orderSourceLabel(source.key)}
                  value={source.revenue}
                  realizedMargin={source.realizedMargin}
                  currencyCode={settings.currencyCode}
                  fraction={source.revenue / maxSourceRevenue}
                />
              ))}
            </>
          )}
        </Card>
      </div>
    </div>
  )
}

function RateCell({ value, label, tone }: { value: number; label: string; tone: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5 text-center">
      <p className={`text-base font-semibold tabular-nums ${tone}`}>
        <Percent value={value} />
      </p>
      <p className="cs-eyebrow leading-tight text-slate-500 dark:text-slate-400">{label}</p>
    </div>
  )
}

function RankRow({
  label,
  value,
  realizedMargin,
  currencyCode,
  fraction,
}: {
  label: string
  value: number
  realizedMargin: number | null
  currencyCode: string
  fraction: number
}) {
  return (
    <MeterRow
      label={label}
      fraction={Number.isFinite(fraction) ? fraction : 0}
      right={<Amount amount={value} currencyCode={currencyCode} size="sm" />}
      sub={
        <p className="text-right text-xs text-slate-500 dark:text-slate-400">
          {realizedMargin === null ? 'Réel : pas encore livré' : `Réel : ${formatMoney(realizedMargin, currencyCode)}`}
        </p>
      }
    />
  )
}
