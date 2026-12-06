import { describe, expect, it } from 'vitest'
import {
  actualCashFlow,
  cashCollectedInRange,
  collected,
  costOfGoods,
  costsAreEngaged,
  deliveryLoss,
  deliveryLossDetail,
  engagedOrderCosts,
  estimatedNetProfit,
  expectedProfit,
  grossProfit,
  itemsTotal,
  orderTotal,
  outstandingAmount,
  overpaymentAmount,
  profitMargin,
  realizedProfit,
  realizedSalesMargin,
  recoveredInventoryValue,
  summarize,
  totalDeliveryLosses,
} from './profitability'
import type { Order, Transaction } from './types'

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return { id: 't1', type: 'payment', amount: 0, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '', ...overrides }
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 10000, unitCost: 4000, quantity: 2 }],
    source: 'whatsapp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    currencyCode: 'XOF',
    transactions: [],
    deliveryFeeCharged: 0,
    deliveryCost: 1000,
    additionalDeliveryCosts: 0,
    packagingCost: 500,
    advertisingAllocation: 500,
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

describe('profitability engine', () => {
  it('computes items total and cost of goods from line items', () => {
    const order = makeOrder()
    expect(itemsTotal(order)).toBe(20000) // 10000 * 2
    expect(costOfGoods(order)).toBe(8000) // 4000 * 2
  })

  it('includes the delivery fee charged to the customer in the order total, separate from items', () => {
    const order = makeOrder({ deliveryFeeCharged: 1500 })
    expect(itemsTotal(order)).toBe(20000)
    expect(orderTotal(order)).toBe(21500)
  })

  it('computes gross profit ignoring delivery/packaging/ads costs', () => {
    const order = makeOrder()
    expect(grossProfit(order)).toBe(12000) // 20000 - 8000
  })

  it('computes estimated net profit including all order costs, assuming full collection', () => {
    const order = makeOrder()
    // orderTotal(20000) - 8000 - (1000 + 0 + 500 + 500 + 0) = 10000
    expect(estimatedNetProfit(order)).toBe(10000)
  })

  it('computes realized profit from the transaction history, not the order total', () => {
    const order = makeOrder({ transactions: [makeTransaction({ type: 'advance', amount: 15000 })] })
    // 15000 - 8000 - 2000 = 5000
    expect(realizedProfit(order)).toBe(5000)
  })

  it('computes outstanding amount when not fully collected', () => {
    const order = makeOrder({ transactions: [makeTransaction({ amount: 12000 })] })
    expect(outstandingAmount(order)).toBe(8000)
  })

  it('reports zero delivery loss for a successfully delivered order', () => {
    const order = makeOrder({ deliveryStatus: 'delivered' })
    expect(deliveryLoss(order)).toBe(0)
  })

  it('computes delivery loss for a refused order with nothing collected and the product not recovered', () => {
    const order = makeOrder({ deliveryStatus: 'refused', transactions: [], returnRecovery: 'lost' })
    // cost of goods (8000) + order costs (2000) - collected (0) = 10000
    expect(deliveryLoss(order)).toBe(10000)
  })

  it('excludes cost of goods from the loss when the product was recovered and is resellable', () => {
    const order = makeOrder({ deliveryStatus: 'returned', transactions: [], returnRecovery: 'resellable' })
    // only the sunk order costs (2000) are lost — the product itself is not
    expect(deliveryLoss(order)).toBe(2000)
  })

  it('conservatively assumes the cost of goods is lost when recovery status is not yet specified', () => {
    const order = makeOrder({ deliveryStatus: 'returned', transactions: [], returnRecovery: null })
    expect(deliveryLoss(order)).toBe(10000)
  })

  it('computes delivery loss for a returned order with a partial refund recovery', () => {
    const order = makeOrder({
      deliveryStatus: 'returned',
      returnRecovery: 'damaged',
      transactions: [makeTransaction({ type: 'advance', amount: 3000 })],
    })
    expect(deliveryLoss(order)).toBe(10000 - 3000)
  })

  it('totalDeliveryLosses (the aggregate) agrees exactly with deliveryLoss (the per-order view) for the same order — confirmed real inconsistency fixed', () => {
    // Before this fix, deliveryLossDetail() only offset `collected()` against operational costs,
    // not against the combined (goods + operational) loss — so the aggregate underestimated how
    // much an advance payment reduced a damaged/lost order's real loss, while the per-order
    // deliveryLoss() (a separate, parallel calculation) got it right. Now both derive from the
    // same deliveryLossDetail(), so they can never disagree.
    const order = makeOrder({
      deliveryStatus: 'returned',
      returnRecovery: 'damaged',
      transactions: [makeTransaction({ type: 'advance', amount: 3000 })],
    })
    const perOrder = deliveryLoss(order)
    const aggregate = totalDeliveryLosses([order]).confirmedLoss
    expect(perOrder).toBe(7000) // 8000 (cost) + 2000 (orderCosts) - 3000 (collected) = 7000
    expect(aggregate).toBe(perOrder)
  })

  it('computes profit margin as a fraction of the order total', () => {
    const order = makeOrder()
    expect(profitMargin(order)).toBeCloseTo(10000 / 20000)
  })

  it('returns zero margin when there is no revenue', () => {
    const order = makeOrder({ items: [] })
    expect(profitMargin(order)).toBe(0)
  })

  it('summarizes multiple orders, excluding cancelled ones entirely, and separates projected vs delivered revenue', () => {
    const delivered = makeOrder({ id: 'o1', deliveryStatus: 'delivered', transactions: [makeTransaction({ amount: 20000 })] })
    const refused = makeOrder({ id: 'o2', deliveryStatus: 'refused', transactions: [], returnRecovery: 'lost' })
    const cancelled = makeOrder({ id: 'o3', deliveryStatus: 'cancelled', transactions: [] })

    const summary = summarize([delivered, refused, cancelled])

    // Confirmed real bug fixed: revenueProjected ("Ventes en cours" on the dashboard) must never
    // include a refused order's total — only the delivered order (still 20000) counts here, since a
    // refused order will never become a sale. It used to wrongly sum to 40000 (delivered + refused).
    expect(summary.revenueProjected).toBe(20000)
    expect(summary.revenueDelivered).toBe(20000) // only the delivered order
    expect(summary.amountCollected).toBe(20000)
    expect(summary.deliveryLoss).toBe(10000) // only from the refused order
  })

  it('revenueProjected also excludes an order whose confirmation was declined, even while deliveryStatus is still active', () => {
    const active = makeOrder({ id: 'o1', deliveryStatus: 'new', transactions: [] })
    const declined = makeOrder({ id: 'o2', confirmationStatus: 'declined', deliveryStatus: 'new', transactions: [] })
    const summary = summarize([active, declined])
    expect(summary.revenueProjected).toBe(20000) // only the active order (2 × 10000) — the declined one contributes nothing
  })

  it('revenueProjected still counts a delivered order even if its confirmationStatus was later marked "declined" — a real sale is never erased from the pipeline total', () => {
    const deliveredDespiteDeclined = makeOrder({ id: 'o1', confirmationStatus: 'declined', deliveryStatus: 'delivered', transactions: [] })
    const summary = summarize([deliveredDespiteDeclined])
    expect(summary.revenueProjected).toBe(20000)
  })

  it('summary.refunded excludes voided refunds — confirmed real bug fixed (summarize() used to have its own duplicate refund-totaling logic that ignored voidedAt)', () => {
    const order = makeOrder({
      transactions: [
        makeTransaction({ amount: 20000 }),
        makeTransaction({ id: 't2', type: 'partial_refund', amount: 5000 }),
        makeTransaction({ id: 't3', type: 'partial_refund', amount: 9999, voidedAt: 123, voidReason: 'erreur' }),
      ],
    })
    const summary = summarize([order])
    expect(summary.refunded).toBe(5000) // not 5000 + 9999
  })

  it('never lets collected() diverge from the transaction history (single source of truth)', () => {
    const order = makeOrder({
      transactions: [makeTransaction({ type: 'advance', amount: 10000 }), makeTransaction({ id: 't2', type: 'payment', amount: 10000 })],
    })
    expect(collected(order)).toBe(20000)
  })

  describe('realized profit respects the real delivery status and only deducts costs actually engaged', () => {
    it('does not treat packaging/delivery costs as spent for a brand-new order that never shipped', () => {
      const order = makeOrder({
        deliveryStatus: 'new',
        dispatchDate: null,
        transactions: [makeTransaction({ type: 'advance', amount: 5000 })],
      })
      expect(costsAreEngaged(order)).toBe(false)
      expect(engagedOrderCosts(order)).toBe(0)
      // 5000 collected - 8000 cost of goods - 0 (costs not yet engaged) = -3000, NOT -5000
      expect(realizedProfit(order)).toBe(5000 - 8000)
    })

    it('does not treat costs as spent for a CANCELLED order that was cancelled before shipping', () => {
      const order = makeOrder({
        deliveryStatus: 'cancelled',
        dispatchDate: null,
        transactions: [makeTransaction({ type: 'advance', amount: 5000 })],
      })
      expect(realizedProfit(order)).toBe(5000 - 8000) // packaging/delivery (1500) excluded — never really spent
    })

    it('DOES treat costs as spent once the order has reached preparation or beyond', () => {
      const order = makeOrder({
        deliveryStatus: 'preparing',
        dispatchDate: null,
        transactions: [makeTransaction({ type: 'advance', amount: 5000 })],
      })
      expect(costsAreEngaged(order)).toBe(true)
      expect(realizedProfit(order)).toBe(5000 - 8000 - 2000) // full order costs now deducted
    })

    it('treats costs as spent for a cancelled order if a dispatch date proves it actually shipped first', () => {
      const order = makeOrder({
        deliveryStatus: 'cancelled',
        dispatchDate: 123456,
        transactions: [makeTransaction({ type: 'advance', amount: 5000 })],
      })
      expect(costsAreEngaged(order)).toBe(true)
      expect(realizedProfit(order)).toBe(5000 - 8000 - 2000)
    })

    it('gives the same realized profit for a still-pending order and a delivered order ONLY when both have the same engaged-cost status', () => {
      // Both are "engaged" statuses here, so they should match.
      const preparing = makeOrder({ deliveryStatus: 'preparing', transactions: [makeTransaction({ amount: 20000 })] })
      const delivered = makeOrder({ deliveryStatus: 'delivered', transactions: [makeTransaction({ amount: 20000 })] })
      expect(realizedProfit(preparing)).toBe(realizedProfit(delivered))
    })
  })
})

// Scenarios from the "CRITICAL FIXES" audit brief, reproduced with the brief's own numbers.
describe('financial engine corrections (critical fixes audit)', () => {
  function orderWithTotal(total: number, overrides: Partial<Order> = {}): Order {
    return makeOrder({
      items: [{ productId: null, name: 'Produit', unitSellingPrice: total, unitCost: 0, quantity: 1 }],
      deliveryFeeCharged: 0,
      deliveryCost: 0,
      packagingCost: 0,
      advertisingAllocation: 0,
      additionalExpenses: 0,
      additionalDeliveryCosts: 0,
      ...overrides,
    })
  }

  describe('1.1 — refused/returned/cancelled orders never show a false outstanding balance', () => {
    it('order total 100000, paid 30000, REFUSED: outstanding is 0, the 30000 stays visible as collected, and it is not counted as delivered revenue', () => {
      const order = orderWithTotal(100000, {
        deliveryStatus: 'refused',
        transactions: [makeTransaction({ amount: 30000 })],
      })
      expect(outstandingAmount(order)).toBe(0)
      expect(collected(order)).toBe(30000) // never silently assumed refunded — no refund transaction exists
      expect(overpaymentAmount(order)).toBe(0)

      const summary = summarize([order])
      expect(summary.outstanding).toBe(0)
      expect(summary.amountCollected).toBe(30000)
      expect(summary.revenueDelivered).toBe(0) // a refused order is never a completed sale
    })

    it('the same holds for a RETURNED order', () => {
      const order = orderWithTotal(100000, { deliveryStatus: 'returned', transactions: [makeTransaction({ amount: 30000 })] })
      expect(outstandingAmount(order)).toBe(0)
    })

    it('the same holds for a CANCELLED order', () => {
      const order = orderWithTotal(100000, { deliveryStatus: 'cancelled', transactions: [makeTransaction({ amount: 30000 })] })
      expect(outstandingAmount(order)).toBe(0)
    })

    it('a delivered order with a balance due still shows it (failed-order orders are the only exception)', () => {
      const order = orderWithTotal(100000, { deliveryStatus: 'delivered', transactions: [makeTransaction({ amount: 30000 })] })
      expect(outstandingAmount(order)).toBe(70000)
    })

    it('an order still in progress (e.g. shipped) still shows its balance due — only closed/failed orders are exempt', () => {
      const order = orderWithTotal(100000, { deliveryStatus: 'shipped', transactions: [makeTransaction({ amount: 30000 })] })
      expect(outstandingAmount(order)).toBe(70000)
    })
  })

  describe('1.5 — overpayment is visible and outstanding never goes negative', () => {
    it('order total 50000, received 60000: outstanding is 0, overpayment is 10000 (never a negative outstanding amount)', () => {
      const order = orderWithTotal(50000, { transactions: [makeTransaction({ amount: 60000 })] })
      expect(outstandingAmount(order)).toBe(0)
      expect(overpaymentAmount(order)).toBe(10000)
      expect(collected(order)).toBe(60000)
    })

    it('summarize() aggregates overpayment separately from outstanding', () => {
      const overpaid = orderWithTotal(50000, { transactions: [makeTransaction({ amount: 60000 })] })
      const underpaid = orderWithTotal(100000, { transactions: [makeTransaction({ amount: 30000 })] })
      const summary = summarize([overpaid, underpaid])
      expect(summary.overpayment).toBe(10000)
      expect(summary.outstanding).toBe(70000)
    })
  })

  describe('1.2 — A/B/C/D/E are separate indicators, never combined into one ambiguous number', () => {
    it('A. expectedProfit is a projection over active (non-failed, non-cancelled) orders only', () => {
      const pending = orderWithTotal(10000, { deliveryStatus: 'new', items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }] })
      const refused = orderWithTotal(10000, { deliveryStatus: 'refused', items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }] })
      // Only the pending order counts: 10000 - 4000 (cost) - 0 (no engaged order costs set) = 6000.
      expect(expectedProfit([pending, refused])).toBe(6000)
    })

    it('A. a declined confirmation excludes an order from expectedProfit even while deliveryStatus is still "new" (confirmed real gap fixed)', () => {
      const declined = orderWithTotal(10000, {
        confirmationStatus: 'declined',
        deliveryStatus: 'new', // delivery never progressed — only confirmationStatus signals this sale is dead
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      })
      expect(expectedProfit([declined])).toBe(0)
    })

    it('A. a PENDING confirmation with deliveryStatus still "new" remains fully counted in expectedProfit', () => {
      const pending = orderWithTotal(10000, {
        confirmationStatus: 'pending',
        deliveryStatus: 'new',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      })
      expect(expectedProfit([pending])).toBe(6000)
    })

    it('A. a CONFIRMED order with deliveryStatus "in_transit" remains fully counted in expectedProfit', () => {
      const inTransit = orderWithTotal(10000, {
        confirmationStatus: 'confirmed',
        deliveryStatus: 'in_transit',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      })
      expect(expectedProfit([inTransit])).toBe(6000)
    })

    it('outstandingAmount returns 0 for a declined-confirmation order, even with deliveryStatus still active — it is never chased for a sale that will not happen', () => {
      const declined = orderWithTotal(10000, { confirmationStatus: 'declined', deliveryStatus: 'awaiting_confirmation' })
      expect(outstandingAmount(declined)).toBe(0)
    })

    it('a DELIVERED order\'s realized profit/margin is unaffected by confirmationStatus, even "declined" after the fact — a real sale stays real', () => {
      const deliveredDespiteDeclined = orderWithTotal(10000, {
        confirmationStatus: 'declined',
        deliveryStatus: 'delivered',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      })
      expect(realizedSalesMargin([deliveredDespiteDeclined])).toBe(6000)
    })

    it('a refused order after a failed delivery attempt is still handled by the existing refusal/return rules regardless of confirmationStatus', () => {
      const refusedAfterAttempt = orderWithTotal(10000, {
        confirmationStatus: 'confirmed', // it WAS confirmed — the customer refused delivery later, a different event
        deliveryStatus: 'refused',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      })
      expect(expectedProfit([refusedAfterAttempt])).toBe(0) // excluded, same as before this change
      expect(outstandingAmount(refusedAfterAttempt)).toBe(0)
    })

    it('B. realizedSalesMargin only counts delivered orders, using the full recorded sale amount', () => {
      const delivered = orderWithTotal(10000, {
        deliveryStatus: 'delivered',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        transactions: [makeTransaction({ amount: 3000 })], // only partially paid — must not matter for B
      })
      const pending = orderWithTotal(10000, { deliveryStatus: 'new', items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }] })
      expect(realizedSalesMargin([delivered, pending])).toBe(6000) // pending order excluded entirely
    })

    it('B. realizedSalesMargin DOES deduct a non-voided refund given on a delivered order (confirmed real bug fixed — it used to ignore refunds entirely)', () => {
      const delivered = orderWithTotal(10000, {
        deliveryStatus: 'delivered',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        transactions: [makeTransaction({ amount: 10000 }), makeTransaction({ type: 'partial_refund', amount: 3000 })],
      })
      // 10000 (sale) - 3000 (refund actually given back) - 4000 (cost) - 0 (no engaged order costs) = 3000.
      expect(realizedSalesMargin([delivered])).toBe(3000)
    })

    it('B. realizedSalesMargin ignores a VOIDED refund — voiding it means it never really happened', () => {
      const delivered = orderWithTotal(10000, {
        deliveryStatus: 'delivered',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        transactions: [
          makeTransaction({ amount: 10000 }),
          makeTransaction({ id: 'r1', type: 'partial_refund', amount: 3000, voidedAt: Date.now(), voidReason: 'erreur de saisie' }),
        ],
      })
      expect(realizedSalesMargin([delivered])).toBe(6000) // same as if the refund never existed
    })

    it('C. actualCashFlow is based purely on recorded transactions and expenses, distinguishing received from refunded', () => {
      const order = orderWithTotal(10000, {
        transactions: [makeTransaction({ amount: 10000 }), makeTransaction({ type: 'partial_refund', amount: 2000 })],
      })
      const result = actualCashFlow([order], [{ amount: 1000 }])
      expect(result).toEqual({ received: 10000, refunded: 2000, expensesPaid: 1000, net: 7000 })
    })

    it('D. totalDeliveryLosses never guesses an unconfirmed product\'s fate, and flags it for clarification instead', () => {
      const confirmedLost = orderWithTotal(10000, {
        deliveryStatus: 'refused',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        returnRecovery: 'lost',
        transactions: [],
      })
      const unconfirmed = orderWithTotal(10000, {
        deliveryStatus: 'returned',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        returnRecovery: null,
        transactions: [],
      })
      const result = totalDeliveryLosses([confirmedLost, unconfirmed])
      expect(result.confirmedLoss).toBe(4000) // only the confirmed-lost order's cost of goods; the unconfirmed one is excluded
      expect(result.ordersNeedingClarification).toBe(1)

      const unconfirmedDetail = deliveryLossDetail(unconfirmed)
      expect(unconfirmedDetail.needsClarification).toBe(true)
      expect(unconfirmedDetail.confirmedLoss).toBe(0) // not guessed as lost — no operational costs sunk either here
    })

    it('E. recoveredInventoryValue counts only confirmed-resellable failed orders, as actual recovered stock, not a loss', () => {
      const resellable = orderWithTotal(10000, {
        deliveryStatus: 'returned',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        returnRecovery: 'resellable',
      })
      const damaged = orderWithTotal(10000, {
        deliveryStatus: 'returned',
        items: [{ productId: null, name: 'P', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
        returnRecovery: 'damaged',
      })
      expect(recoveredInventoryValue([resellable, damaged])).toBe(4000) // only the resellable one
    })
  })

  describe('2.1 — cash-flow statistics use transaction dates, not order creation dates', () => {
    it('a payment made two days after order creation is attributed to its own date, not the order\'s', () => {
      const order = orderWithTotal(10000, {
        createdAt: Date.parse('2026-12-02'),
        transactions: [
          makeTransaction({ amount: 4000, date: Date.parse('2026-12-02') }),
          makeTransaction({ amount: 6000, date: Date.parse('2026-12-04') }),
        ],
      })
      const dec2 = cashCollectedInRange([order], Date.parse('2026-12-02'), Date.parse('2026-12-02T23:59:59'))
      const dec4 = cashCollectedInRange([order], Date.parse('2026-12-04'), Date.parse('2026-12-04T23:59:59'))
      expect(dec2.received).toBe(4000)
      expect(dec4.received).toBe(6000) // the December 4 payment must appear in December 4 stats, not December 2
    })

    it('a refund is attributed to its own transaction date, separate from payments', () => {
      const order = orderWithTotal(10000, {
        transactions: [
          makeTransaction({ amount: 10000, date: Date.parse('2026-12-01') }),
          makeTransaction({ type: 'partial_refund', amount: 2000, date: Date.parse('2026-12-05') }),
        ],
      })
      const result = cashCollectedInRange([order], Date.parse('2026-12-05'), Date.parse('2026-12-05T23:59:59'))
      expect(result.received).toBe(0)
      expect(result.refunded).toBe(2000)
    })
  })
})
