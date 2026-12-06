import { dinero, allocate, toSnapshot } from 'dinero.js'
import {
  costOfGoods,
  deliveryLoss,
  estimatedNetProfit,
  isClosedForProjection,
  isDeclinedWithoutOutcome,
  itemsTotal,
  lineTotal,
  orderCosts,
  orderTotal,
} from './profitability'
import { totalRefunded } from './transactions'
import { UNRESOLVED_DELIVERY_STATUSES } from './types'
import type { Order } from './types'
import type { MinorUnits } from './money'

/**
 * Splits an integer amount across the given non-negative integer weights so the parts sum back to
 * `amount` EXACTLY — unlike naive `Math.round(amount * share)` per weight, which can drift from
 * the true total (proven: splitting 100 three equal ways via naive rounding gives 33+33+33=99, not
 * 100). Uses `dinero.js`'s `allocate()` (a standard largest-remainder algorithm) with a plain
 * base-10 descriptor — not one of dinero's own currency objects, since this function only ever
 * allocates an already-computed integer minor-units cost, never a value in a specific real
 * currency's own precision (that precision was already applied upstream, by our own
 * `fractionDigitsFor()` — using dinero's bundled currency table here would risk picking up its
 * ISO-literal (but practically wrong for this app) treatment of currencies like MRU, see
 * `AUDIT.md` section 8).
 */
function allocateByWeights(amount: MinorUnits, weights: MinorUnits[]): MinorUnits[] {
  if (amount === 0) return weights.map(() => 0)
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  const safeWeights = totalWeight > 0 ? weights : weights.map(() => 1) // no revenue to split by: fall back to an even split rather than dividing by zero
  const amountToSplit = dinero({ amount, currency: { code: 'XXX', base: 10, exponent: 0 } })
  return allocate(amountToSplit, safeWeights).map((share) => toSnapshot(share).amount)
}

export interface RateStats {
  /** Orders still genuinely in progress (not yet delivered/refused/returned/cancelled, and confirmation not declined) — excluded from the rates below. */
  unresolvedCount: number
  /** Orders that reached a final outcome: delivered, refused, returned, cancelled, or a declined confirmation. */
  resolvedCount: number
  deliveredRate: number
  /** Delivery FAILURES only (the courier/customer refused the physical delivery) — a distinct concept from `declinedRate`, see `isDeclinedWithoutOutcome`. */
  refusedRate: number
  /**
   * Confirmed real bug fixed: a returned order was already counted in `resolvedCount` (the shared
   * denominator) but had no rate of its own anywhere — `deliveredRate + refusedRate + cancelledRate +
   * declinedRate` could silently add up to less than 100% whenever any order had been returned,
   * with no visible number explaining the gap.
   */
  returnedRate: number
  cancelledRate: number
  /** Customer declined CONFIRMATION (before or regardless of any delivery attempt) — never blended into `refusedRate`. */
  declinedRate: number
}

/**
 * Rates are computed over *resolved* orders only (delivered/refused/returned/cancelled, or a
 * declined confirmation — see `isDeclinedWithoutOutcome`: confirmed real gap fixed, a declined
 * confirmation used to stay counted as "unresolved" just because `deliveryStatus` hadn't moved,
 * diluting the denominator as if that order's outcome were still unknown, when it's already final).
 * An order still "in transit" is neither a success nor a failure yet, so counting it in the
 * denominator would artificially dilute every rate. The five rates below are mutually exclusive and
 * share the exact same denominator (`resolvedCount`), so they always sum to 1 (barring float
 * rounding) — no order is ever double-counted across two of them.
 */
export function computeRates(orders: Order[]): RateStats {
  const isGenuinelyUnresolved = (o: Order) => UNRESOLVED_DELIVERY_STATUSES.includes(o.deliveryStatus) && !isDeclinedWithoutOutcome(o)
  const unresolved = orders.filter(isGenuinelyUnresolved)
  const resolved = orders.filter((o) => !isGenuinelyUnresolved(o))
  const total = resolved.length
  if (total === 0) {
    return {
      unresolvedCount: unresolved.length,
      resolvedCount: 0,
      deliveredRate: 0,
      refusedRate: 0,
      returnedRate: 0,
      cancelledRate: 0,
      declinedRate: 0,
    }
  }
  return {
    unresolvedCount: unresolved.length,
    resolvedCount: total,
    deliveredRate: resolved.filter((o) => o.deliveryStatus === 'delivered').length / total,
    refusedRate: resolved.filter((o) => o.deliveryStatus === 'refused').length / total,
    returnedRate: resolved.filter((o) => o.deliveryStatus === 'returned').length / total,
    cancelledRate: resolved.filter((o) => o.deliveryStatus === 'cancelled').length / total,
    declinedRate: resolved.filter(isDeclinedWithoutOutcome).length / total,
  }
}

export interface GroupProfitability {
  key: string
  revenue: MinorUnits
  /** Estimated net margin/profit: a pipeline projection across every active order (excludes refused/returned/cancelled), costs included. Kept as `profit` for backward compatibility. */
  profit: MinorUnits
  quantity: number
  /** Gross margin only (selling price minus purchase cost) — ignores delivery/packaging/ad costs entirely. Never use this alone to declare a "most profitable" product/area: see `FINANCIAL_RULES.md`. */
  grossMargin: MinorUnits
  /** Margin from DELIVERED orders only — the only ones that represent a completed sale. `null` when there isn't yet a single delivered order to compute it from: show "Données insuffisantes", never invent a number. */
  realizedMargin: MinorUnits | null
}

/**
 * Per-product profit is an ESTIMATE: an order's packaging/delivery/ad costs apply to the whole
 * order, not to one specific line, so each line absorbs a share of them proportional to its
 * share of that order's item revenue. This is a documented allocation method, not an invented
 * number, but it is still an approximation — the UI must label it as such. `grossMargin` and
 * `realizedMargin` are kept separate so a product is never ranked "most profitable" using only
 * sellingPrice-cost (gross margin) when its realized, cost-inclusive margin may tell another story.
 *
 * `profit` allocates the exact same FULL projected costs (`orderCosts()`) that `estimatedNetProfit`/
 * `expectedProfit`/`areaProfitability`/`sourceRevenue` already use for indicator A — confirmed real
 * bug fixed: this used to allocate only `engagedOrderCosts` (zero before an order reaches
 * preparation/shipping), so the very same order contributed its full projected costs to the
 * dashboard/city/source totals but near-zero costs to a product's ranking here, making the same
 * order's profit look contradictory across screens. `engagedOrderCosts`/`costsAreEngaged` remain
 * correct for `realizedProfit()` (an actual CASH metric, a different indicator entirely) — they are
 * simply the wrong basis for this pipeline PROJECTION, per `FINANCIAL_RULES.md` section 2's formula
 * for "Profit net estimé" (no engagement condition).
 *
 * A closed order (refused/returned/cancelled delivery, OR a declined confirmation — see
 * `isClosedForProjection`) is not part of the sales pipeline — same rule as indicator A
 * (`expectedProfit`). It must never inflate (or deflate) a product's `revenue`/`profit` ranking
 * alongside genuinely active or delivered orders; its real cost already has its own dedicated
 * metrics (`deliveryLoss`, `totalDeliveryLosses`, `averageReturnCost`).
 *
 * A non-voided refund on a delivered order reduces `realizedMargin` too — same rule as indicator B
 * (`realizedSalesMargin`), a refund is money genuinely given back, not a collection-timing question.
 * When an order has several lines, the refund is split across them using the exact same
 * revenue-weighted `allocateByWeights` method already used for operational costs — there's no
 * record of which specific line a refund was "for", so this is the same documented estimate, not an
 * invented per-line number; see `FINANCIAL_RULES.md`.
 */
export function productProfitability(orders: Order[]): GroupProfitability[] {
  interface Accumulator extends GroupProfitability {
    deliveredCount: number
  }
  const byProduct = new Map<string, Accumulator>()

  function entryFor(name: string): Accumulator {
    const existing = byProduct.get(name)
    if (existing) return existing
    const created: Accumulator = { key: name, revenue: 0, profit: 0, grossMargin: 0, realizedMargin: 0, quantity: 0, deliveredCount: 0 }
    byProduct.set(name, created)
    return created
  }

  for (const order of orders.filter((o) => !isClosedForProjection(o))) {
    const estimatedCostsToAllocate = orderCosts(order) // full projected costs — same basis as `estimatedNetProfit`/area/source
    const isDelivered = order.deliveryStatus === 'delivered'
    const refundToAllocate = isDelivered ? totalRefunded(order.transactions) : 0

    // Allocated once per order, across every line at once, so the parts always sum back to the
    // order's real cost (or refund) exactly — never drifting the way a per-line `Math.round` would.
    const lineWeights = order.items.map((item) => lineTotal(item))
    const estimatedAllocations = allocateByWeights(estimatedCostsToAllocate, lineWeights)
    const refundAllocations = refundToAllocate > 0 ? allocateByWeights(refundToAllocate, lineWeights) : null
    // Confirmed real inconsistency fixed: `orderTotal()` (used by estimatedNetProfit, area/source
    // rankings and the dashboard) includes `deliveryFeeCharged`, but this function used to build
    // its profit from `itemsTotal()` only — the very same order could show two different profits
    // depending on the screen. The billed delivery fee is allocated across the order's lines with
    // the exact same revenue-weighted method as the costs, so the shares always sum back to it.
    const feeAllocations = allocateByWeights(order.deliveryFeeCharged, lineWeights)

    order.items.forEach((item, index) => {
      const entry = entryFor(item.name)
      const revenue = lineTotal(item)
      const grossLineMargin = (item.unitSellingPrice - item.unitCost) * item.quantity

      entry.revenue += revenue
      entry.grossMargin += grossLineMargin
      entry.profit += grossLineMargin + feeAllocations[index] - estimatedAllocations[index]
      entry.quantity += item.quantity

      if (isDelivered) {
        const refundShare = refundAllocations ? refundAllocations[index] : 0
        entry.realizedMargin =
          (entry.realizedMargin ?? 0) + grossLineMargin + feeAllocations[index] - estimatedAllocations[index] - refundShare
        entry.deliveredCount += 1
      }
    })
  }

  return Array.from(byProduct.values())
    .map(({ deliveredCount, ...entry }) => ({ ...entry, realizedMargin: deliveredCount > 0 ? entry.realizedMargin : null }))
    .sort((a, b) => b.profit - a.profit)
}

/**
 * Sorted by actual full profit (including operational costs), not revenue or gross margin alone.
 * A closed order (see `isClosedForProjection`) is excluded entirely, and `realizedMargin` deducts any
 * non-voided refund — see `productProfitability`'s doc comment for both rules.
 */
export function areaProfitability(orders: Order[]): GroupProfitability[] {
  interface Accumulator extends GroupProfitability {
    deliveredCount: number
  }
  const byArea = new Map<string, Accumulator>()

  for (const order of orders.filter((o) => !isClosedForProjection(o))) {
    const key = order.customerSnapshot.city.trim() || 'Non renseignée'
    const entry = byArea.get(key) ?? { key, revenue: 0, profit: 0, grossMargin: 0, realizedMargin: 0, quantity: 0, deliveredCount: 0 }
    const isDelivered = order.deliveryStatus === 'delivered'

    entry.revenue += orderTotal(order)
    entry.profit += estimatedNetProfit(order)
    entry.grossMargin += itemsTotal(order) - costOfGoods(order)
    entry.quantity += 1
    if (isDelivered) {
      entry.realizedMargin = (entry.realizedMargin ?? 0) + (orderTotal(order) - totalRefunded(order.transactions) - costOfGoods(order) - orderCosts(order))
      entry.deliveredCount += 1
    }
    byArea.set(key, entry)
  }

  return Array.from(byArea.values())
    .map(({ deliveredCount, ...entry }) => ({ ...entry, realizedMargin: deliveredCount > 0 ? entry.realizedMargin : null }))
    .sort((a, b) => b.profit - a.profit)
}

export interface SourceRevenue {
  key: string
  /** Revenue of every active order from this source (excludes refused/returned/cancelled) — a pipeline figure, includes orders not yet delivered. */
  revenue: MinorUnits
  /** Estimated net profit (projection) — kept as `profit` for backward compatibility with existing call sites. */
  profit: MinorUnits
  quantity: number
  /** Margin from DELIVERED orders only. `null` when this source has no delivered order yet — "Données insuffisantes", never an invented 0. See `GroupProfitability.realizedMargin`. */
  realizedMargin: MinorUnits | null
}

/**
 * A closed order (see `isClosedForProjection`) is excluded entirely from these per-source totals, and
 * `realizedMargin` deducts any non-voided refund — see `productProfitability`'s doc comment.
 */
export function sourceRevenue(orders: Order[]): SourceRevenue[] {
  interface Accumulator extends SourceRevenue {
    deliveredCount: number
  }
  const bySource = new Map<string, Accumulator>()
  for (const order of orders.filter((o) => !isClosedForProjection(o))) {
    const entry = bySource.get(order.source) ?? { key: order.source, revenue: 0, profit: 0, quantity: 0, realizedMargin: 0, deliveredCount: 0 }
    const isDelivered = order.deliveryStatus === 'delivered'
    entry.revenue += orderTotal(order)
    entry.profit += estimatedNetProfit(order)
    entry.quantity += 1
    if (isDelivered) {
      entry.realizedMargin = (entry.realizedMargin ?? 0) + (orderTotal(order) - totalRefunded(order.transactions) - costOfGoods(order) - orderCosts(order))
      entry.deliveredCount += 1
    }
    bySource.set(order.source, entry)
  }
  return Array.from(bySource.values())
    .map(({ deliveredCount, ...entry }) => ({ ...entry, realizedMargin: deliveredCount > 0 ? entry.realizedMargin : null }))
    .sort((a, b) => b.revenue - a.revenue)
}

export function averageReturnCost(orders: Order[]): MinorUnits {
  const failed = orders.filter((o) => o.deliveryStatus === 'refused' || o.deliveryStatus === 'returned')
  if (failed.length === 0) return 0
  const total = failed.reduce((sum, order) => sum + deliveryLoss(order), 0)
  return Math.round(total / failed.length)
}

/**
 * "Panier moyen" — average order value across orders still genuinely in the sales pipeline, plus
 * delivered orders (a completed sale is never excluded from this average, no matter what its
 * `confirmationStatus` says — same `isClosedForProjection` rule used everywhere else). Confirmed
 * real bug fixed: this used to only exclude `cancelled` orders, so a refused, returned, or
 * declined-confirmation order — none of which represent a real completed or still-possible sale —
 * dragged the average down (or up) alongside genuinely active ones. Returns 0 (not a misleading
 * number) when there is no data.
 */
export function averageOrderValue(orders: Order[]): MinorUnits {
  const included = orders.filter((o) => !isClosedForProjection(o))
  if (included.length === 0) return 0
  const total = included.reduce((sum, order) => sum + orderTotal(order), 0)
  return Math.round(total / included.length)
}
