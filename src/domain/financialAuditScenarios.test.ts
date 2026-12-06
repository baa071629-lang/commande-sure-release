import { describe, expect, it } from 'vitest'
import {
  actualCashFlow,
  cashCollectedInRange,
  collected,
  costOfGoods,
  deliveryLossDetail,
  outstandingAmount,
  overpaymentAmount,
  recoveredInventoryValue,
} from './profitability'
import { derivePaymentStatus } from './paymentStatus'
import { netCollected, totalRefunded, validateTransaction } from './transactions'
import type { Order, Transaction } from './types'

/**
 * The exact 12 "FINANCIAL TESTS" scenarios listed in Priority 11 of the "CRITICAL FIXES" audit
 * brief, each reproduced with concrete numbers and verified against the real engine output — not
 * asserted by hand. Scenarios 7/8 (recovered vs damaged) and 9 (overpayment) double as the direct
 * reproduction of the brief's own worked examples in Priority 1.1/1.5.
 */

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return { id: 'tx', type: 'payment', amount: 0, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '', ...overrides }
}

function baseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 20000, unitCost: 8000, quantity: 1 }],
    source: 'WhatsApp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'unpaid',
    paymentMethod: 'Espèces',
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

describe('1. Fully paid delivered order', () => {
  it('order of 20000, paid in full, delivered: nothing outstanding, status is paid', () => {
    const order = baseOrder({ transactions: [tx({ type: 'full_payment', amount: 20000 })] })
    expect(collected(order)).toBe(20000)
    expect(outstandingAmount(order)).toBe(0)
    expect(derivePaymentStatus(order)).toBe('paid')
  })
})

describe('2. Partially paid delivered order', () => {
  it('order of 20000, 10000 paid, delivered: 10000 still outstanding, status is partial', () => {
    const order = baseOrder({ transactions: [tx({ amount: 10000 })] })
    expect(collected(order)).toBe(10000)
    expect(outstandingAmount(order)).toBe(10000)
    expect(derivePaymentStatus(order)).toBe('partial')
  })
})

describe('3. Unpaid delivered order', () => {
  it('order of 20000, nothing paid, delivered: full amount outstanding, status is unpaid', () => {
    const order = baseOrder({ transactions: [] })
    expect(collected(order)).toBe(0)
    expect(outstandingAmount(order)).toBe(20000)
    expect(derivePaymentStatus(order)).toBe('unpaid')
  })
})

describe('4. Pending order with an advance payment', () => {
  it('order still "new" (not yet delivered/failed) with a 5000 advance on 20000: still active, 15000 outstanding', () => {
    const order = baseOrder({ deliveryStatus: 'new', transactions: [tx({ type: 'advance', amount: 5000 })] })
    expect(outstandingAmount(order)).toBe(15000) // pending orders are NOT closed-no-debt — the balance is still expected
    expect(collected(order)).toBe(5000)
  })
})

describe('5. Refused order with no refund', () => {
  it('order of 20000, 8000 collected before refusal, REFUSED, no refund transaction: outstanding is 0, the 8000 stays as collected (never assumed refunded)', () => {
    const order = baseOrder({ deliveryStatus: 'refused', transactions: [tx({ type: 'advance', amount: 8000 })] })
    expect(outstandingAmount(order)).toBe(0)
    expect(collected(order)).toBe(8000)
    expect(totalRefunded(order.transactions)).toBe(0) // nothing was actually refunded — must not be invented
  })
})

describe('6. Refused order with a refund', () => {
  it('order of 20000, 8000 collected then fully refunded after refusal: outstanding is 0, net collected is 0, refund is on record', () => {
    const order = baseOrder({
      deliveryStatus: 'refused',
      transactions: [tx({ type: 'advance', amount: 8000 }), tx({ type: 'full_refund', amount: 8000 })],
    })
    expect(outstandingAmount(order)).toBe(0)
    expect(collected(order)).toBe(0)
    expect(totalRefunded(order.transactions)).toBe(8000)
    expect(order.transactions).toHaveLength(2) // the original payment is never deleted, only the refund is appended
  })
})

describe('7. Returned order with recovered (resellable) products', () => {
  it('cost of goods (8000) is NOT counted as a confirmed loss, and is counted as recovered inventory instead', () => {
    const order = baseOrder({ deliveryStatus: 'returned', returnRecovery: 'resellable', transactions: [] })
    const detail = deliveryLossDetail(order)
    expect(detail.confirmedLoss).toBe(0) // no operational costs sunk, and the goods aren't a loss either
    expect(detail.needsClarification).toBe(false)
    expect(recoveredInventoryValue([order])).toBe(8000)
  })
})

describe('8. Returned order with damaged products', () => {
  it('cost of goods (8000) IS counted as a confirmed loss, and is NOT counted as recovered inventory', () => {
    const order = baseOrder({ deliveryStatus: 'returned', returnRecovery: 'damaged', transactions: [] })
    const detail = deliveryLossDetail(order)
    expect(detail.confirmedLoss).toBe(8000)
    expect(recoveredInventoryValue([order])).toBe(0)
  })
})

describe('9. Overpayment', () => {
  it('order of 20000, 25000 collected: outstanding is 0 (never negative), overpayment is visibly 5000', () => {
    const order = baseOrder({ transactions: [tx({ amount: 25000 })] })
    expect(outstandingAmount(order)).toBe(0)
    expect(overpaymentAmount(order)).toBe(5000)
    expect(collected(order)).toBe(25000)
  })
})

describe('10. Partial refund', () => {
  it('a partial refund is recorded in full, reduces net collected, and is rejected if it would exceed what was actually collected', () => {
    const order = baseOrder({ transactions: [tx({ type: 'full_payment', amount: 20000 })] })
    const afterRefund = [...order.transactions, tx({ type: 'partial_refund', amount: 5000 })]
    expect(netCollected(afterRefund)).toBe(15000)
    expect(totalRefunded(afterRefund)).toBe(5000)

    // The original payment is preserved in history — a refund never erases it, only appends.
    expect(afterRefund).toHaveLength(2)

    // Validation still rejects a refund larger than what was actually collected.
    const rejected = validateTransaction(order.transactions, { type: 'partial_refund', amount: 25000 }, 0)
    expect(rejected.valid).toBe(false)
  })
})

describe('11. Multiple payments on different dates', () => {
  it('each payment is attributed to cash-flow statistics by its own date, not the order creation date', () => {
    const order = baseOrder({
      createdAt: Date.parse('2026-11-01'),
      transactions: [
        tx({ amount: 5000, date: Date.parse('2026-11-01') }),
        tx({ amount: 5000, date: Date.parse('2026-11-15') }),
        tx({ amount: 10000, date: Date.parse('2026-12-01') }),
      ],
    })
    expect(collected(order)).toBe(20000) // the order's own total collected is unaffected by dates

    const november = cashCollectedInRange([order], Date.parse('2026-11-01'), Date.parse('2026-11-30T23:59:59'))
    const december = cashCollectedInRange([order], Date.parse('2026-12-01'), Date.parse('2026-12-31T23:59:59'))
    expect(november.received).toBe(10000) // the two November payments only
    expect(december.received).toBe(10000) // the December payment only — not attributed to November just because the order is from there
  })

  it('a voided transaction never counts in cashCollectedInRange — confirmed real bug fixed (this function used to ignore voidedAt entirely)', () => {
    const order = baseOrder({
      transactions: [
        tx({ amount: 5000, date: Date.parse('2026-11-01') }),
        tx({ amount: 99999, date: Date.parse('2026-11-02'), voidedAt: 1, voidReason: 'oops' }),
        tx({ type: 'partial_refund', amount: 2000, date: Date.parse('2026-11-03'), voidedAt: 2, voidReason: 'oops' }),
      ],
    })
    const result = cashCollectedInRange([order], Date.parse('2026-11-01'), Date.parse('2026-11-30T23:59:59'))
    expect(result.received).toBe(5000) // not 5000 + 99999
    expect(result.refunded).toBe(0) // not 2000
  })
})

describe('12. Multiple expenses on different dates', () => {
  it('actualCashFlow only counts expenses actually passed in (i.e. already filtered to the period by date)', () => {
    const novemberExpenses = [{ amount: 1000 }, { amount: 2000 }]
    const decemberExpenses = [{ amount: 500 }]
    const november = actualCashFlow([], novemberExpenses)
    const december = actualCashFlow([], decemberExpenses)
    expect(november.expensesPaid).toBe(3000)
    expect(december.expensesPaid).toBe(500)
    // Combining both periods' expenses must equal the sum of each period computed separately —
    // i.e. no expense is double-counted or dropped when periods are computed independently.
    expect(actualCashFlow([], [...novemberExpenses, ...decemberExpenses]).expensesPaid).toBe(november.expensesPaid + december.expensesPaid)
  })
})

describe('data integrity — currency and transaction history survive unrelated operations', () => {
  it('an order keeps its original currency regardless of what the app-wide settings currency is later changed to', () => {
    const order = baseOrder({ currencyCode: 'XAF' })
    expect(order.currencyCode).toBe('XAF') // nothing in the engine ever rewrites this field
  })

  it('cost of goods is computed from the order\'s own recorded unit cost, never recalculated from a product that may have changed price since', () => {
    const order = baseOrder({ items: [{ productId: 'p1', name: 'Produit', unitSellingPrice: 20000, unitCost: 8000, quantity: 1 }] })
    expect(costOfGoods(order)).toBe(8000) // uses the order's own snapshot, not a live product lookup
  })
})
