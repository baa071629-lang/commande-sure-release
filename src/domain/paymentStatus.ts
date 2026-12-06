import type { PaymentStatus } from './types'
import { collected, orderTotal } from './profitability'
import type { Order } from './types'

export function derivePaymentStatus(order: Pick<Order, 'items' | 'deliveryFeeCharged' | 'transactions'>): PaymentStatus {
  const total = orderTotal(order)
  const paid = collected(order)
  if (paid <= 0) return 'unpaid'
  if (paid >= total) return 'paid'
  return 'partial'
}
