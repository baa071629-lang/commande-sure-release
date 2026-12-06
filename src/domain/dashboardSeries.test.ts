import { describe, expect, it } from 'vitest'
import { buildDailySeries } from './dashboardSeries'
import type { Order, Transaction } from './types'

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return { id: 't', type: 'payment', amount: 0, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '', ...overrides }
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o',
    orderNumber: 1,
    customerId: null,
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

const DEC_2 = Date.parse('2026-12-02T10:00:00Z')
const DEC_4 = Date.parse('2026-12-04T10:00:00Z')

describe('buildDailySeries — revenue uses order creation date, cash flow uses transaction dates', () => {
  it('attributes an order created Dec 2 with a payment made Dec 4 to two different days', () => {
    const order = makeOrder({
      createdAt: DEC_2,
      transactions: [tx({ amount: 4000, date: DEC_2 }), tx({ amount: 6000, date: DEC_4 })],
    })
    const series = buildDailySeries([order], 0)
    const dec2 = series.find((p) => p.date === '2026-12-02')!
    const dec4 = series.find((p) => p.date === '2026-12-04')!

    expect(dec2.revenue).toBe(10000) // the order's full revenue, on its creation day
    expect(dec2.received).toBe(4000) // only the payment actually made that day
    expect(dec4.revenue).toBe(0) // no order was created on Dec 4
    expect(dec4.received).toBe(6000) // the Dec 4 payment must appear here, not under Dec 2
  })

  it('does not miss a payment on an order created before the requested range', () => {
    const order = makeOrder({ createdAt: Date.parse('2026-01-01'), transactions: [tx({ amount: 5000, date: DEC_4 })] })
    const series = buildDailySeries([order], DEC_2) // range starts Dec 2 — order itself predates it
    expect(series.find((p) => p.date === '2026-01-01')).toBeUndefined() // order creation excluded (before range)
    expect(series.find((p) => p.date === '2026-12-04')?.received).toBe(5000) // but the payment inside the range is still counted
  })

  it('excludes cancelled orders from revenue, but still records their recorded transactions (e.g. a refund of an earlier payment)', () => {
    const order = makeOrder({
      deliveryStatus: 'cancelled',
      createdAt: DEC_2,
      transactions: [tx({ type: 'partial_refund', amount: 1000, date: DEC_4 })],
    })
    const series = buildDailySeries([order], 0)
    expect(series.find((p) => p.date === '2026-12-02')).toBeUndefined() // cancelled order contributes no revenue
    expect(series.find((p) => p.date === '2026-12-04')?.refunded).toBe(1000)
  })

  it('excludes a refused order from revenue, but still records its actual payment/refund transactions (confirmed real bug fixed)', () => {
    const order = makeOrder({
      deliveryStatus: 'refused',
      createdAt: DEC_2,
      transactions: [tx({ amount: 3000, date: DEC_2 }), tx({ type: 'partial_refund', amount: 1000, date: DEC_4 })],
    })
    const series = buildDailySeries([order], 0)
    expect(series.find((p) => p.date === '2026-12-02')?.revenue).toBe(0) // refused — never a projected sale
    expect(series.find((p) => p.date === '2026-12-02')?.received).toBe(3000) // real money actually received stays visible
    expect(series.find((p) => p.date === '2026-12-04')?.refunded).toBe(1000)
  })

  it('excludes a declined-confirmation order from revenue even while deliveryStatus is still "new" (confirmed real bug fixed)', () => {
    const order = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'new', createdAt: DEC_2 })
    const series = buildDailySeries([order], 0)
    expect(series.find((p) => p.date === '2026-12-02')).toBeUndefined() // no revenue and no transactions — no point at all for this day
  })

  it('still counts a delivered order\'s revenue even if its confirmationStatus is later "declined" — a real sale is never hidden from the chart', () => {
    const order = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'delivered', createdAt: DEC_2 })
    const series = buildDailySeries([order], 0)
    expect(series.find((p) => p.date === '2026-12-02')?.revenue).toBe(10000)
  })

  it('respects an end boundary', () => {
    const order = makeOrder({ createdAt: DEC_2, transactions: [tx({ amount: 1000, date: DEC_4 })] })
    const series = buildDailySeries([order], 0, DEC_2)
    expect(series.find((p) => p.date === '2026-12-04')).toBeUndefined()
  })

  it('a voided transaction never moved real money — excluded from both "received" and "refunded", confirmed real bug fixed', () => {
    // Reproduces a real bug found during a corrective-fixes pass: this function iterated
    // order.transactions directly without checking voidedAt, unlike transactions.ts's own
    // totalPaid()/totalRefunded(). A voided payment/refund used to still show up in the daily chart.
    const order = makeOrder({
      createdAt: DEC_2,
      transactions: [
        tx({ amount: 4000, date: DEC_4 }), // active — must count
        tx({ amount: 9999, date: DEC_4, voidedAt: 123, voidReason: 'Erreur de saisie' }), // voided — must NOT count
        tx({ type: 'partial_refund', amount: 1500, date: DEC_4, voidedAt: 456, voidReason: 'Annulé' }), // voided refund — must NOT count
      ],
    })
    const series = buildDailySeries([order], 0)
    const dec4 = series.find((p) => p.date === '2026-12-04')!
    expect(dec4.received).toBe(4000) // not 4000 + 9999
    expect(dec4.refunded).toBe(0) // not 1500
  })
})
