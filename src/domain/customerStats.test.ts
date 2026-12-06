import { describe, expect, it } from 'vitest'
import { computeCustomerStats } from './customerStats'
import type { Order, Transaction } from './types'

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return { id: 't', type: 'payment', amount: 0, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '', ...overrides }
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o',
    orderNumber: 1,
    customerId: 'c1',
    customerSnapshot: { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    source: 'whatsapp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    currencyCode: 'XOF',
    transactions: [],
    deliveryFeeCharged: 0,
    deliveryCost: 0,
    additionalDeliveryCosts: 0,
    packagingCost: 0,
    advertisingAllocation: 0,
    additionalExpenses: 0,
    courier: '',
    dispatchDate: null,
    deliveryDate: null,
    returnDate: null,
    refusalReason: '',
    returnRecovery: null,
    notes: '',
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

describe('computeCustomerStats — spending grouped by currency, never summed across currencies (confirmed real bug fixed)', () => {
  it('returns a single-currency total for a customer who only ever ordered in one currency', () => {
    const orders = [
      makeOrder({ currencyCode: 'XOF', transactions: [tx({ amount: 10000 })] }),
      makeOrder({ currencyCode: 'XOF', transactions: [tx({ amount: 5000 })] }),
    ]
    const stats = computeCustomerStats(orders)
    expect(stats.totalSpentByCurrency).toEqual([{ currencyCode: 'XOF', amount: 15000 }])
  })

  it('keeps XOF and EUR spending as two SEPARATE totals, never added together', () => {
    const orders = [
      makeOrder({ currencyCode: 'XOF', transactions: [tx({ amount: 10000 })] }),
      makeOrder({ currencyCode: 'EUR', transactions: [tx({ amount: 50 })] }),
    ]
    const stats = computeCustomerStats(orders)
    expect(stats.totalSpentByCurrency).toHaveLength(2)
    expect(stats.totalSpentByCurrency.find((entry) => entry.currencyCode === 'XOF')?.amount).toBe(10000)
    expect(stats.totalSpentByCurrency.find((entry) => entry.currencyCode === 'EUR')?.amount).toBe(50)
    // Confirms no entry is the naive (wrong) sum of both.
    expect(stats.totalSpentByCurrency.some((entry) => entry.amount === 10050)).toBe(false)
  })

  it('a refund reduces the total for its OWN currency only', () => {
    const orders = [
      makeOrder({ currencyCode: 'XOF', transactions: [tx({ amount: 10000 }), tx({ id: 'r1', type: 'partial_refund', amount: 3000 })] }),
      makeOrder({ currencyCode: 'EUR', transactions: [tx({ amount: 50 })] }),
    ]
    const stats = computeCustomerStats(orders)
    expect(stats.totalSpentByCurrency.find((entry) => entry.currencyCode === 'XOF')?.amount).toBe(7000)
    expect(stats.totalSpentByCurrency.find((entry) => entry.currencyCode === 'EUR')?.amount).toBe(50)
  })

  it('returns an empty array (not a crash or a 0 entry) for a customer with no orders', () => {
    expect(computeCustomerStats([]).totalSpentByCurrency).toEqual([])
  })

  it('totalOrders/deliveredOrders/refusedOrders are unaffected by currency grouping', () => {
    const orders = [
      makeOrder({ currencyCode: 'XOF', deliveryStatus: 'delivered' }),
      makeOrder({ currencyCode: 'EUR', deliveryStatus: 'refused' }),
    ]
    const stats = computeCustomerStats(orders)
    expect(stats.totalOrders).toBe(2)
    expect(stats.deliveredOrders).toBe(1)
    expect(stats.refusedOrders).toBe(1)
  })
})
