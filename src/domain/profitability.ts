import type { MinorUnits } from './money'
import { isActiveTransaction, netCollected, totalPaid, totalRefunded } from './transactions'
import { CLOSED_NO_DEBT_STATUSES, FAILED_DELIVERY_STATUSES, REFUND_TRANSACTION_TYPES } from './types'
import type { DeliveryStatus, Expense, Order as OrderType } from './types'

/** Statuses at which operational costs (packaging, delivery, ads...) have plausibly actually been spent. */
const STATUSES_WITH_ENGAGED_COSTS: DeliveryStatus[] = ['preparing', 'shipped', 'in_transit', 'delivered', 'refused', 'returned']

/**
 * Formulas documented in FINANCIAL_RULES.md. All inputs/outputs are integer
 * minor-units amounts — never floating point. This module is the single
 * source of truth for every financial number shown anywhere in the app
 * (dashboard, order detail, statistics, reports, customer stats). No screen
 * should recompute these from raw order fields itself.
 */

export function lineTotal(item: Pick<OrderType['items'][number], 'unitSellingPrice' | 'quantity'>): MinorUnits {
  return item.unitSellingPrice * item.quantity
}

/** Sum of product line items only — does not include the delivery fee charged to the customer. */
export function itemsTotal(order: Pick<OrderType, 'items'>): MinorUnits {
  return order.items.reduce((total, item) => total + lineTotal(item), 0)
}

export function costOfGoods(order: Pick<OrderType, 'items'>): MinorUnits {
  return order.items.reduce((total, item) => total + item.unitCost * item.quantity, 0)
}

/** What the customer owes in total: products plus any delivery fee billed to them. */
export function orderTotal(order: Pick<OrderType, 'items' | 'deliveryFeeCharged'>): MinorUnits {
  return itemsTotal(order) + order.deliveryFeeCharged
}

/** Operating costs tied to this order — all expenses, never includes `deliveryFeeCharged` (that's revenue, not a cost). */
export function orderCosts(
  order: Pick<
    OrderType,
    'packagingCost' | 'deliveryCost' | 'additionalDeliveryCosts' | 'advertisingAllocation' | 'additionalExpenses'
  >,
): MinorUnits {
  return (
    order.packagingCost +
    order.deliveryCost +
    order.additionalDeliveryCosts +
    order.advertisingAllocation +
    order.additionalExpenses
  )
}

/** Net cash actually collected so far for this order, from its transaction history (payments minus refunds). */
export function collected(order: Pick<OrderType, 'transactions'>): MinorUnits {
  return netCollected(order.transactions)
}

/**
 * Whether operational costs (packaging/delivery/ads/other) can be trusted as actually spent yet,
 * rather than figures the seller pre-filled before anything was really shipped. True once the order
 * has reached preparation or beyond, or as soon as a dispatch date is recorded (hard evidence it shipped),
 * regardless of the current status label (e.g. cancelled mid-shipping still really incurred the cost).
 */
export function costsAreEngaged(order: Pick<OrderType, 'deliveryStatus' | 'dispatchDate'>): boolean {
  return STATUSES_WITH_ENGAGED_COSTS.includes(order.deliveryStatus) || order.dispatchDate !== null
}

/** Operational costs counted only once there is real evidence they were actually spent — see `costsAreEngaged`. */
export function engagedOrderCosts(
  order: Pick<
    OrderType,
    'deliveryStatus' | 'dispatchDate' | 'packagingCost' | 'deliveryCost' | 'additionalDeliveryCosts' | 'advertisingAllocation' | 'additionalExpenses'
  >,
): MinorUnits {
  return costsAreEngaged(order) ? orderCosts(order) : 0
}

/** Product margin only: ignores delivery/packaging/ads costs and collection status. */
export function grossProfit(order: OrderType): MinorUnits {
  return itemsTotal(order) - costOfGoods(order)
}

/** Projection assuming the order total is eventually collected in full. Never present this as cash in hand. */
export function estimatedNetProfit(order: OrderType): MinorUnits {
  return orderTotal(order) - costOfGoods(order) - orderCosts(order)
}

/**
 * Actual cash-based result: the number sellers should trust as "real profit". Only deducts
 * operational costs once there's real evidence they were spent (see `engagedOrderCosts`) — a
 * cancelled order that never shipped must not have phantom packaging/delivery costs subtracted.
 */
export function realizedProfit(order: OrderType): MinorUnits {
  return collected(order) - costOfGoods(order) - engagedOrderCosts(order)
}

/**
 * What the customer still genuinely owes. Two corrections over the naive `orderTotal - collected`:
 * (1) a closed order (see `isClosedForProjection`: refused/returned/cancelled delivery, OR a
 * declined confirmation) is never going to be fulfilled — the customer is never chased for its
 * unpaid remainder, so this returns 0, no matter how little was collected; (2) this never goes
 * negative — an overpayment is reported separately by `overpaymentAmount`, never as a negative
 * "amount owed".
 */
export function outstandingAmount(order: OrderType): MinorUnits {
  if (isClosedForProjection(order)) return 0
  return Math.max(0, orderTotal(order) - collected(order))
}

/** The customer paid more than the order's total — money the seller may owe back. Never implied by a negative outstanding amount. */
export function overpaymentAmount(order: OrderType): MinorUnits {
  return Math.max(0, collected(order) - orderTotal(order))
}

/**
 * An order is out of the active sales pipeline — and must never inflate a revenue/profit
 * projection or an outstanding balance — once it's deliveryStatus-closed (see
 * `CLOSED_NO_DEBT_STATUSES`) OR the customer has declined confirmation. Confirmed real gap fixed:
 * a seller can mark `confirmationStatus: 'declined'` on an order whose `deliveryStatus` is still
 * `new`/`awaiting_confirmation`/etc. (the two fields are set independently in `OrderDetailPage`) —
 * that order will never be fulfilled, exactly like a refused/returned/cancelled one, so every
 * function that already excludes those must exclude this too. Does NOT affect a `delivered` order's
 * realized results (`realizedProfit`, `realizedSalesMargin`, `productProfitability.realizedMargin`,
 * etc.) — those already key on `deliveryStatus === 'delivered'` alone, a real sale that happened
 * stays real regardless of what `confirmationStatus` says after the fact.
 */
export function isClosedForProjection(order: Pick<OrderType, 'deliveryStatus' | 'confirmationStatus'>): boolean {
  // A delivered order is a real, completed sale no matter what `confirmationStatus` says — the two
  // fields are set independently, so a stale/mistaken "declined" left over on an order that went on
  // to be delivered anyway must never erase that real result from a projection/ranking function
  // that also handles delivered orders (see `productProfitability` etc.).
  if (order.deliveryStatus === 'delivered') return false
  return CLOSED_NO_DEBT_STATUSES.includes(order.deliveryStatus) || order.confirmationStatus === 'declined'
}

/**
 * A declined confirmation whose delivery status hasn't already given it its own clear outcome
 * (delivered/refused/returned/cancelled) — it should be counted and displayed on its own, never
 * blended into a "pending"/"confirmed"/"unresolved" bucket (dashboard counters, delivery-rate
 * statistics) just because `deliveryStatus` hasn't moved yet. A delivery FAILURE (refused/returned)
 * is a distinct concept from a customer DECLINING confirmation — this keeps the two from merging;
 * an order that's both (e.g. refused after a failed delivery attempt, independent of confirmation)
 * is reported under its own refused/returned/cancelled/delivered bucket instead, same as
 * `isClosedForProjection`.
 */
export function isDeclinedWithoutOutcome(order: Pick<OrderType, 'deliveryStatus' | 'confirmationStatus'>): boolean {
  return (
    order.confirmationStatus === 'declined' &&
    order.deliveryStatus !== 'delivered' &&
    !FAILED_DELIVERY_STATUSES.includes(order.deliveryStatus) &&
    order.deliveryStatus !== 'cancelled'
  )
}

export interface DeliveryLossDetail {
  /**
   * Confirmed financial loss on this failed order: cost of goods (unless confirmed resellable) plus
   * operational costs, minus whatever was actually collected and kept — never negative (an order
   * where the seller came out ahead shows 0 loss, never a "negative loss" netted into an aggregate).
   * `0` while `needsClarification` is true: an unconfirmed product's cost is never guessed either way.
   */
  confirmedLoss: MinorUnits
  /** True when the order failed delivery but the seller hasn't said yet what happened to the product. */
  needsClarification: boolean
}

/**
 * THE single source of truth for indicator D (delivery losses) — both the per-order view
 * (`deliveryLoss`) and the aggregate (`totalDeliveryLosses`) derive from this one calculation, so
 * they can never drift apart. Money already collected (e.g. an advance paid before the order was
 * refused) offsets the FULL loss (goods + operational costs combined) — not just the operational
 * costs — since cash in hand is fungible regardless of which part of the loss it offsets.
 */
export function deliveryLossDetail(order: OrderType): DeliveryLossDetail {
  if (!FAILED_DELIVERY_STATUSES.includes(order.deliveryStatus)) {
    return { confirmedLoss: 0, needsClarification: false }
  }
  if (order.returnRecovery === null) {
    // The product's fate is unknown — only the sunk operational costs are a CONFIRMED loss so far
    // (cost of goods is neither assumed lost nor assumed recovered until the seller says which).
    return { confirmedLoss: Math.max(0, orderCosts(order) - collected(order)), needsClarification: true }
  }
  const goodsLost = order.returnRecovery === 'resellable' ? 0 : costOfGoods(order)
  return { confirmedLoss: Math.max(0, goodsLost + orderCosts(order) - collected(order)), needsClarification: false }
}

/**
 * Per-order loss for the single-order detail view. While the product's fate is still unclarified,
 * conservatively shows the worst case (as if the goods were lost) as a warning to the seller — the
 * aggregate `totalDeliveryLosses` never does this, it only ever counts CONFIRMED losses. Built from
 * the exact same `deliveryLossDetail` so the two can never calculate a different number for the
 * same order.
 */
export function deliveryLoss(order: OrderType): MinorUnits {
  const detail = deliveryLossDetail(order)
  if (!detail.needsClarification) return detail.confirmedLoss
  return Math.max(0, costOfGoods(order) + orderCosts(order) - collected(order))
}

export interface DeliveryLossSummary {
  /** Sum of `deliveryLossDetail(order).confirmedLoss` across every order — never includes an unconfirmed product's cost. */
  confirmedLoss: MinorUnits
  /** How many failed orders still need the seller to say what happened to the product, before their cost can be counted either way. */
  ordersNeedingClarification: number
}

/** D: Delivery losses, aggregated — see `deliveryLossDetail`. */
export function totalDeliveryLosses(orders: OrderType[]): DeliveryLossSummary {
  let confirmedLoss = 0
  let ordersNeedingClarification = 0
  for (const order of orders) {
    const detail = deliveryLossDetail(order)
    confirmedLoss += detail.confirmedLoss
    if (detail.needsClarification) ordersNeedingClarification += 1
  }
  return { confirmedLoss, ordersNeedingClarification }
}

/** E: cost-of-goods value of failed-delivery products the seller has confirmed are resellable — recovered stock, not a loss. */
export function recoveredInventoryValue(orders: OrderType[]): MinorUnits {
  return orders
    .filter((order) => FAILED_DELIVERY_STATUSES.includes(order.deliveryStatus) && order.returnRecovery === 'resellable')
    .reduce((total, order) => total + costOfGoods(order), 0)
}

/**
 * A: EXPECTED PROFIT — a projection over every order that hasn't already failed/been cancelled or
 * had its confirmation declined (see `isClosedForProjection`), assuming each is eventually
 * collected in full. An ESTIMATE: never present this as cash in hand.
 */
export function expectedProfit(orders: OrderType[]): MinorUnits {
  return orders.filter((order) => !isClosedForProjection(order)).reduce((total, order) => total + estimatedNetProfit(order), 0)
}

/**
 * B: REALIZED SALES MARGIN — margin booked on sales that actually happened (delivered orders
 * only), using the full recorded sale amount and its real costs, regardless of how much of it has
 * been collected in cash so far (that timing question is indicator C, not this one) — a payment not
 * yet collected does NOT reduce this number. A non-voided REFUND is different: it means part of the
 * sale was genuinely reversed and money was actually given back, so it permanently reduces the
 * margin actually booked on this order, unlike a merely-not-yet-collected payment.
 */
export function realizedSalesMargin(orders: OrderType[]): MinorUnits {
  return orders
    .filter((order) => order.deliveryStatus === 'delivered')
    .reduce((total, order) => total + orderTotal(order) - totalRefunded(order.transactions) - costOfGoods(order) - orderCosts(order), 0)
}

export interface CashFlowResult {
  received: MinorUnits
  refunded: MinorUnits
  expensesPaid: MinorUnits
  /** received - refunded - expensesPaid. The one number that reflects money that actually moved. */
  net: MinorUnits
}

/**
 * C: ACTUAL CASH FLOW — purely from recorded transactions and expenses, never from order status
 * or totals. Pass orders/expenses already filtered to the transactions/expenses whose own dates
 * fall in the period of interest (see `cashCollectedInRange` for date-based filtering).
 */
export function actualCashFlow(orders: Pick<OrderType, 'transactions'>[], expenses: Pick<Expense, 'amount'>[] = []): CashFlowResult {
  let received = 0
  let refunded = 0
  for (const order of orders) {
    received += totalPaid(order.transactions)
    refunded += totalRefunded(order.transactions)
  }
  const expensesPaid = expenses.reduce((total, expense) => total + expense.amount, 0)
  return { received, refunded, expensesPaid, net: received - refunded - expensesPaid }
}

/**
 * Cash-flow statistics must use each transaction's own date, never the order's creation date —
 * a payment collected days after the order was created belongs to the day it was actually paid.
 * Scans every order regardless of when it was created, so a payment landing inside [start, end]
 * is never missed just because its order was created earlier.
 */
/**
 * Single entry point for the dashboard's cash-flow card: combines the transaction-dated cash
 * collection with the expense-dated general expenses. An UI that added those two itself would
 * duplicate a financial rule — see FINANCIAL_RULES.md ("un seul moteur métier").
 */
export function actualCashFlowInRange(
  orders: OrderType[],
  expenses: Pick<Expense, 'amount'>[],
  start: number,
  end: number = Infinity,
): CashFlowResult {
  const { received, refunded } = cashCollectedInRange(orders, start, end)
  const expensesPaid = expenses.reduce((total, expense) => total + expense.amount, 0)
  return { received, refunded, expensesPaid, net: received - refunded - expensesPaid }
}

export function cashCollectedInRange(orders: OrderType[], start: number, end: number = Infinity): { received: MinorUnits; refunded: MinorUnits } {
  let received = 0
  let refunded = 0
  for (const order of orders) {
    for (const transaction of order.transactions) {
      if (!isActiveTransaction(transaction)) continue // a voided transaction never moved real money
      if (transaction.date < start || transaction.date > end) continue
      if (REFUND_TRANSACTION_TYPES.includes(transaction.type)) refunded += transaction.amount
      else received += transaction.amount
    }
  }
  return { received, refunded }
}

/** Estimated net profit margin as a fraction (e.g. 0.25 = 25%). Returns 0 when there is no revenue. */
export function profitMargin(order: OrderType): number {
  const total = orderTotal(order)
  if (total === 0) return 0
  return estimatedNetProfit(order) / total
}

export interface ProfitabilitySummary {
  /** Revenue of every order still genuinely in the sales pipeline — excludes a closed order (see `isClosedForProjection`: refused/returned/cancelled delivery, or a declined confirmation). A pipeline projection, not cash in hand. */
  revenueProjected: MinorUnits
  /** Revenue of orders that were actually delivered — the only orders that represent a completed sale. */
  revenueDelivered: MinorUnits
  amountCollected: MinorUnits
  /** Never negative, and never includes a refused/returned/cancelled order's unpaid remainder — see `outstandingAmount`. */
  outstanding: MinorUnits
  /** Total paid beyond what was owed, across orders — see `overpaymentAmount`. Money that may need to be refunded. */
  overpayment: MinorUnits
  refunded: MinorUnits
  costOfGoods: MinorUnits
  grossProfit: MinorUnits
  estimatedNetProfit: MinorUnits
  realizedProfit: MinorUnits
  deliveryLoss: MinorUnits
  /** A — projection over active (non-failed, non-cancelled) orders. An estimate, never cash in hand. See `expectedProfit`. */
  expectedProfit: MinorUnits
  /** B — margin booked on delivered orders only, using their full recorded amounts. See `realizedSalesMargin`. */
  realizedSalesMargin: MinorUnits
  /** D — confirmed delivery losses, excluding any order whose product fate the seller hasn't confirmed yet. See `totalDeliveryLosses`. */
  deliveryLossConfirmed: MinorUnits
  /** D — count of failed orders still needing the seller to confirm what happened to the product. */
  ordersNeedingClarification: number
  /** E — cost-of-goods value of confirmed-resellable returned/refused products: recovered stock, not a loss. See `recoveredInventoryValue`. */
  recoveredInventoryValue: MinorUnits
}

export function summarize(orders: OrderType[]): ProfitabilitySummary {
  const active = orders.filter((order) => order.deliveryStatus !== 'cancelled')
  const delivered = active.filter((order) => order.deliveryStatus === 'delivered')
  const lossSummary = totalDeliveryLosses(active)
  // Confirmed real bug fixed: `revenueProjected` ("Ventes en cours" on the dashboard) previously
  // summed every non-cancelled order's total, including a refused/returned/declined-confirmation
  // order that will never actually sell — it must only count orders still genuinely in the pipeline.
  const projectable = active.filter((order) => !isClosedForProjection(order))
  return {
    revenueProjected: projectable.reduce((total, order) => total + orderTotal(order), 0),
    revenueDelivered: delivered.reduce((total, order) => total + orderTotal(order), 0),
    amountCollected: active.reduce((total, order) => total + collected(order), 0),
    outstanding: active.reduce((total, order) => total + outstandingAmount(order), 0),
    overpayment: active.reduce((total, order) => total + overpaymentAmount(order), 0),
    refunded: active.reduce((total, order) => total + totalRefunded(order.transactions), 0),
    costOfGoods: active.reduce((total, order) => total + costOfGoods(order), 0),
    grossProfit: active.reduce((total, order) => total + grossProfit(order), 0),
    estimatedNetProfit: active.reduce((total, order) => total + estimatedNetProfit(order), 0),
    realizedProfit: active.reduce((total, order) => total + realizedProfit(order), 0),
    deliveryLoss: active.reduce((total, order) => total + deliveryLoss(order), 0),
    expectedProfit: expectedProfit(active),
    realizedSalesMargin: realizedSalesMargin(active),
    deliveryLossConfirmed: lossSummary.confirmedLoss,
    ordersNeedingClarification: lossSummary.ordersNeedingClarification,
    recoveredInventoryValue: recoveredInventoryValue(active),
  }
}
