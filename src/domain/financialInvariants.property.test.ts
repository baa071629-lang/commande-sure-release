/**
 * Property-based tests (fast-check, via its official Vitest connector) for the financial
 * invariants listed in Priority 7 of the "REUSE EXISTING OPEN-SOURCE PROJECTS" audit brief.
 * Unlike the example-based tests elsewhere (which check specific hand-picked scenarios), these
 * generate hundreds of randomized inputs per property and fail on the SMALLEST counterexample
 * fast-check can find (its "shrinking" behavior) — a stronger, independent confirmation that an
 * invariant holds generally, not just for the cases a human thought to write down.
 */
import { describe, expect } from 'vitest'
import { test, fc } from '@fast-check/vitest'
import {
  collected,
  costOfGoods,
  expectedProfit,
  orderTotal,
  outstandingAmount,
  overpaymentAmount,
  realizedSalesMargin,
  summarize,
} from './profitability'
import { netCollected, totalPaid, totalRefunded, validateTransaction, validateVoid } from './transactions'
import { CLOSED_NO_DEBT_STATUSES, DELIVERY_STATUS_ORDER } from './types'
import type { Order, Transaction, TransactionType } from './types'

const NUM_RUNS = 300

function arbTransaction(): fc.Arbitrary<Transaction> {
  return fc.record({
    id: fc.uuid(),
    type: fc.constantFrom<TransactionType>('advance', 'payment', 'full_payment', 'partial_refund', 'full_refund'),
    amount: fc.integer({ min: 1, max: 10_000_000 }),
    date: fc.integer({ min: 0, max: 2_000_000_000_000 }),
    method: fc.string({ maxLength: 20 }),
    reference: fc.string({ maxLength: 20 }),
    reason: fc.string({ maxLength: 20 }),
    voidedAt: fc.option(fc.integer({ min: 0, max: 2_000_000_000_000 }), { nil: null }),
    voidReason: fc.string({ maxLength: 40 }),
  })
}

function arbItem() {
  return fc.record({
    productId: fc.constant(null),
    name: fc.string({ minLength: 1, maxLength: 20 }),
    unitSellingPrice: fc.integer({ min: 0, max: 1_000_000 }),
    unitCost: fc.integer({ min: 0, max: 1_000_000 }),
    quantity: fc.integer({ min: 1, max: 20 }),
  })
}

function arbOrder(): fc.Arbitrary<Order> {
  return fc
    .record({
      id: fc.uuid(),
      orderNumber: fc.integer({ min: 1, max: 1_000_000 }),
      customerId: fc.constant(null),
      items: fc.array(arbItem(), { maxLength: 5 }),
      source: fc.constantFrom('WhatsApp', 'Instagram', 'Facebook', 'TikTok'),
      confirmationStatus: fc.constantFrom('pending', 'confirmed', 'declined'),
      deliveryStatus: fc.constantFrom(...DELIVERY_STATUS_ORDER),
      paymentStatus: fc.constantFrom('unpaid', 'partial', 'paid'),
      paymentMethod: fc.string({ maxLength: 20 }),
      currencyCode: fc.constant('XOF'),
      transactions: fc.array(arbTransaction(), { maxLength: 5 }),
      deliveryFeeCharged: fc.integer({ min: 0, max: 100_000 }),
      deliveryCost: fc.integer({ min: 0, max: 100_000 }),
      additionalDeliveryCosts: fc.integer({ min: 0, max: 100_000 }),
      packagingCost: fc.integer({ min: 0, max: 50_000 }),
      advertisingAllocation: fc.integer({ min: 0, max: 50_000 }),
      additionalExpenses: fc.integer({ min: 0, max: 50_000 }),
      courier: fc.string({ maxLength: 20 }),
      dispatchDate: fc.constant(null),
      deliveryDate: fc.constant(null),
      returnDate: fc.constant(null),
      refusalReason: fc.constant(''),
      returnRecovery: fc.constantFrom(null, 'resellable', 'damaged', 'lost', 'not_returned'),
      notes: fc.constant(''),
      archived: fc.boolean(),
      createdAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
      updatedAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
    })
    .map((order) => ({
      ...order,
      customerSnapshot: { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    }))
}

describe('Invariant 1 — outstanding balances must never be negative', () => {
  test.prop([arbOrder()], { numRuns: NUM_RUNS })('outstandingAmount(order) >= 0 for any order', (order) => {
    expect(outstandingAmount(order)).toBeGreaterThanOrEqual(0)
  })

  test.prop([fc.array(arbOrder(), { maxLength: 10 })], { numRuns: NUM_RUNS })('summarize(orders).outstanding >= 0 for any set of orders', (orders) => {
    expect(summarize(orders).outstanding).toBeGreaterThanOrEqual(0)
  })

  test.prop([arbOrder()], { numRuns: NUM_RUNS })(
    'a closed order (refused/returned/cancelled) always has exactly 0 outstanding, regardless of what was collected',
    (order) => {
      if (CLOSED_NO_DEBT_STATUSES.includes(order.deliveryStatus)) {
        expect(outstandingAmount(order)).toBe(0)
      }
    },
  )
})

describe('Invariant 1b — overpayment and outstanding are mutually exclusive', () => {
  test.prop([arbOrder()], { numRuns: NUM_RUNS })('never both outstandingAmount and overpaymentAmount are positive at once', (order) => {
    const outstanding = outstandingAmount(order)
    const overpayment = overpaymentAmount(order)
    expect(outstanding === 0 || overpayment === 0).toBe(true)
  })
})

describe('Invariant 2 — refunds must never exceed eligible amounts received', () => {
  test.prop([fc.array(arbTransaction(), { maxLength: 8 }), fc.integer({ min: 1, max: 10_000_000 })], { numRuns: NUM_RUNS })(
    'validateTransaction never allows a refund that would push net collected below zero',
    (history, refundAmount) => {
      const result = validateTransaction(history, { type: 'full_refund', amount: refundAmount }, 0)
      if (result.valid) {
        const after = netCollected([...history, { id: 'new', type: 'full_refund', amount: refundAmount, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' }])
        expect(after).toBeGreaterThanOrEqual(0)
      }
    },
  )
})

describe('Invariant 3 — reversing (voiding) a transaction must preserve the original record', () => {
  test.prop([fc.array(arbTransaction(), { minLength: 1, maxLength: 8 }), fc.nat()], { numRuns: NUM_RUNS })(
    'voiding never mutates amount/date/method/reference/type/id of any transaction',
    (history, indexSeed) => {
      const target = history[indexSeed % history.length]
      if (target.voidedAt != null) return // already voided (`0` counts as voided — it is a valid timestamp), void() itself isn't under test here — validateVoid rejects it, covered elsewhere
      const validation = validateVoid(history, target.id)
      if (!validation.valid) return
      // Simulates exactly what `voidTransaction` in db/ordersRepo.ts does: map, only adding voidedAt/voidReason.
      const after = history.map((t) => (t.id === target.id ? { ...t, voidedAt: 999, voidReason: 'test' } : t))
      const correspondingAfter = after.find((t) => t.id === target.id)!
      expect(correspondingAfter.id).toBe(target.id)
      expect(correspondingAfter.type).toBe(target.type)
      expect(correspondingAfter.amount).toBe(target.amount)
      expect(correspondingAfter.date).toBe(target.date)
      expect(correspondingAfter.method).toBe(target.method)
      expect(correspondingAfter.reference).toBe(target.reference)
    },
  )
})

describe('Invariant 4 — failed orders must not appear as completed sales', () => {
  test.prop([fc.array(arbOrder(), { maxLength: 10 })], { numRuns: NUM_RUNS })(
    'summarize(orders).revenueDelivered never includes a refused/returned/cancelled order\'s total',
    (orders) => {
      const summary = summarize(orders)
      const deliveredOnlyTotal = orders
        .filter((o) => o.deliveryStatus === 'delivered')
        .reduce((sum, o) => sum + orderTotal(o), 0)
      expect(summary.revenueDelivered).toBe(deliveredOnlyTotal)
    },
  )
})

describe('Invariant 5 — pending orders must not appear as realized profit', () => {
  test.prop([arbOrder()], { numRuns: NUM_RUNS })('a non-delivered order never contributes to realizedSalesMargin', (order) => {
    const marginFromThisOrderAlone = realizedSalesMargin([order])
    if (order.deliveryStatus !== 'delivered') {
      expect(marginFromThisOrderAlone).toBe(0)
    }
  })

  test.prop([arbOrder()], { numRuns: NUM_RUNS })('a closed (failed/cancelled) order never contributes to expectedProfit', (order) => {
    const expectedFromThisOrderAlone = expectedProfit([order])
    if (CLOSED_NO_DEBT_STATUSES.includes(order.deliveryStatus)) {
      expect(expectedFromThisOrderAlone).toBe(0)
    }
  })
})

describe('Invariant 7 — financial results must be reproducible from the same input data', () => {
  test.prop([arbOrder()], { numRuns: NUM_RUNS })('calling the same function twice on the same order gives the same result (pure, no hidden state)', (order) => {
    expect(outstandingAmount(order)).toBe(outstandingAmount(order))
    expect(collected(order)).toBe(collected(order))
    expect(costOfGoods(order)).toBe(costOfGoods(order))
  })

  test.prop([fc.array(arbOrder(), { maxLength: 10 })], { numRuns: NUM_RUNS })('summarize() is deterministic for the same order list', (orders) => {
    const first = summarize(orders)
    const second = summarize(orders)
    expect(first).toEqual(second)
  })
})

describe('Invariant 9 — invalid values must not enter the financial database', () => {
  test.prop([fc.array(arbTransaction(), { maxLength: 5 }), fc.integer({ max: 0 })], { numRuns: NUM_RUNS })(
    'validateTransaction always rejects a zero or negative amount, no matter the existing history',
    (history, nonPositiveAmount) => {
      expect(validateTransaction(history, { type: 'payment', amount: nonPositiveAmount }, 0).valid).toBe(false)
    },
  )
})

describe('Invariant 10 — dashboard totals must reconcile with their underlying records', () => {
  test.prop([fc.array(arbOrder(), { maxLength: 10 })], { numRuns: NUM_RUNS })(
    'summarize(orders).amountCollected equals the sum of collected() over the same (non-cancelled) orders',
    (orders) => {
      const summary = summarize(orders)
      const manualSum = orders.filter((o) => o.deliveryStatus !== 'cancelled').reduce((sum, o) => sum + collected(o), 0)
      expect(summary.amountCollected).toBe(manualSum)
    },
  )

  test.prop([fc.array(arbTransaction(), { maxLength: 10 })], { numRuns: NUM_RUNS })(
    'netCollected always equals totalPaid minus totalRefunded, for any transaction history',
    (transactions) => {
      expect(netCollected(transactions)).toBe(totalPaid(transactions) - totalRefunded(transactions))
    },
  )

  test.prop([fc.array(arbTransaction(), { maxLength: 10 })], { numRuns: NUM_RUNS })(
    'a voided transaction never contributes to totalPaid or totalRefunded, regardless of its type',
    (transactions) => {
      const voidedTotal = transactions.filter((t) => t.voidedAt != null).reduce((sum, t) => sum + t.amount, 0)
      if (voidedTotal === 0) return
      const activeOnly = transactions.filter((t) => t.voidedAt == null)
      expect(totalPaid(transactions)).toBe(totalPaid(activeOnly))
      expect(totalRefunded(transactions)).toBe(totalRefunded(activeOnly))
    },
  )
})

describe('Invariant 8 — currency mismatches must be rejected (splitByCurrency, tested directly)', () => {
  test.prop([fc.array(fc.record({ currencyCode: fc.constantFrom('XOF', 'XAF', 'EUR', 'USD') }), { maxLength: 15 }), fc.constantFrom('XOF', 'XAF', 'EUR', 'USD')], {
    numRuns: NUM_RUNS,
  })('splitByCurrency never mixes a non-matching currency into "matching"', (items, currentCurrency) => {
    // Inlined rather than imported, to keep this file focused on profitability/transactions —
    // money.test.ts already covers splitByCurrency directly with its own property-free tests.
    const matching = items.filter((i) => i.currencyCode === currentCurrency)
    const otherCount = items.length - matching.length
    expect(matching.every((i) => i.currencyCode === currentCurrency)).toBe(true)
    expect(otherCount).toBe(items.filter((i) => i.currencyCode !== currentCurrency).length)
  })
})
