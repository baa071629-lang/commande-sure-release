import type { Order } from './types'

/**
 * Returns the payment method used most often across past orders, restricted to methods still
 * configured in Settings (a method removed from Settings must never be suggested again).
 * Returns null when there isn't enough history to suggest anything.
 */
export function mostUsedPaymentMethod(orders: Order[], availableMethods: string[]): string | null {
  const counts = new Map<string, number>()
  for (const order of orders) {
    if (!order.paymentMethod || !availableMethods.includes(order.paymentMethod)) continue
    counts.set(order.paymentMethod, (counts.get(order.paymentMethod) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [method, count] of counts) {
    if (count > bestCount) {
      best = method
      bestCount = count
    }
  }
  return best
}
