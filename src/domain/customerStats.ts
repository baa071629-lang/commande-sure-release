import type { MinorUnits } from './money'
import { collected } from './profitability'
import type { Order } from './types'

export interface CustomerStats {
  totalOrders: number
  deliveredOrders: number
  refusedOrders: number
  /**
   * Net of refunds — money actually kept from this customer — grouped by each order's OWN
   * `currencyCode`, sorted by amount descending. Confirmed real bug fixed: a customer's orders in
   * different currencies (e.g. some in XOF, some in EUR) used to be summed into one raw integer and
   * formatted under whatever currency the app happens to be set to right now — meaningless, since
   * adding 10000 (XOF) and 50 (EUR) is not "10050" of anything. Never combine entries from this
   * array into a single number.
   */
  totalSpentByCurrency: Array<{ currencyCode: string; amount: MinorUnits }>
}

export function computeCustomerStats(orders: Order[]): CustomerStats {
  const spentByCurrency = new Map<string, MinorUnits>()
  for (const order of orders) {
    spentByCurrency.set(order.currencyCode, (spentByCurrency.get(order.currencyCode) ?? 0) + collected(order))
  }
  return {
    totalOrders: orders.length,
    deliveredOrders: orders.filter((order) => order.deliveryStatus === 'delivered').length,
    refusedOrders: orders.filter((order) => order.deliveryStatus === 'refused').length,
    totalSpentByCurrency: Array.from(spentByCurrency.entries())
      .map(([currencyCode, amount]) => ({ currencyCode, amount }))
      .sort((a, b) => b.amount - a.amount),
  }
}
