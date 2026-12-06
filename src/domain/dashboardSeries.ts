import { dayKey } from './dateRanges'
import { isClosedForProjection, orderTotal } from './profitability'
import { isActiveTransaction } from './transactions'
import { REFUND_TRANSACTION_TYPES } from './types'
import type { Order } from './types'

export interface DailyPoint {
  date: string
  /** Revenue of orders created that day — an order statistic, keyed by the order's own creation date. */
  revenue: number
  /** Cash received that day, from transactions dated that day — never the order's creation date. */
  received: number
  /** Cash refunded that day, from transactions dated that day. */
  refunded: number
}

/**
 * Builds one point per day that has activity (an order created, or a payment/refund recorded),
 * sorted chronologically. Revenue and cash-flow are deliberately built from two different dates —
 * see FINANCIAL_RULES.md "Dates used for statistics": an order's revenue is attributed to when it
 * was created, but a payment or refund is attributed to its own transaction date, even if that
 * falls on a different day (or month) than the order itself. Mixing the two would misattribute a
 * late payment to the wrong day. `orders` should NOT be pre-filtered by creation date — pass every
 * order so a payment landing in `start`..`end` is never missed just because its order is older.
 */
export function buildDailySeries(orders: Order[], start: number, end: number = Infinity): DailyPoint[] {
  const byDay = new Map<string, DailyPoint>()

  function pointFor(key: string): DailyPoint {
    const existing = byDay.get(key)
    if (existing) return existing
    const created: DailyPoint = { date: key, revenue: 0, received: 0, refunded: 0 }
    byDay.set(key, created)
    return created
  }

  // Confirmed real bug fixed: `revenue` ("Commandes créées" on the chart) used to count every
  // non-cancelled order, including a refused/returned/declined-confirmation one that will never
  // become a sale — it must use the same projection-exclusion rule as `summarize().revenueProjected`.
  for (const order of orders) {
    if (isClosedForProjection(order)) continue
    if (order.createdAt < start || order.createdAt > end) continue
    pointFor(dayKey(order.createdAt)).revenue += orderTotal(order)
  }

  // Actual cash received/refunded must stay visible regardless of the order's delivery status — a
  // cancelled order's real payment or refund still genuinely happened and is never hidden here.
  for (const order of orders) {
    for (const transaction of order.transactions) {
      if (!isActiveTransaction(transaction)) continue // a voided transaction never moved real money
      if (transaction.date < start || transaction.date > end) continue
      const point = pointFor(dayKey(transaction.date))
      if (REFUND_TRANSACTION_TYPES.includes(transaction.type)) point.refunded += transaction.amount
      else point.received += transaction.amount
    }
  }

  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date))
}
