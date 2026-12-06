import { describe, expect, it } from 'vitest'
import { areaProfitability, averageOrderValue, averageReturnCost, computeRates, productProfitability, sourceRevenue } from './statistics'
import { estimatedNetProfit } from './profitability'
import type { Order, Transaction } from './types'

function tx(amount: number, type: Transaction['type'] = 'payment'): Transaction {
  return { id: 't', type, amount, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '' }
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: '', phone: '', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
    items: [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 400, quantity: 1 }],
    source: 'whatsapp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cash',
    currencyCode: 'XOF',
    transactions: [tx(1000)],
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

describe('statistics', () => {
  it('computes delivered/refused/cancelled rates over RESOLVED orders only, excluding orders still in progress', () => {
    const orders = [
      makeOrder({ deliveryStatus: 'delivered' }),
      makeOrder({ deliveryStatus: 'delivered' }),
      makeOrder({ deliveryStatus: 'refused' }),
      makeOrder({ deliveryStatus: 'cancelled' }),
      makeOrder({ deliveryStatus: 'in_transit' }), // not resolved — must not dilute the rates
      makeOrder({ deliveryStatus: 'new' }), // not resolved
    ]
    const rates = computeRates(orders)
    expect(rates.resolvedCount).toBe(4) // delivered x2, refused, cancelled
    expect(rates.unresolvedCount).toBe(2)
    expect(rates.deliveredRate).toBeCloseTo(0.5) // 2/4, not 2/6
    expect(rates.refusedRate).toBeCloseTo(0.25)
    expect(rates.cancelledRate).toBeCloseTo(0.25)
  })

  it('returns zero rates and zero resolved count for an empty order list', () => {
    const rates = computeRates([])
    expect(rates).toEqual({
      unresolvedCount: 0,
      resolvedCount: 0,
      deliveredRate: 0,
      refusedRate: 0,
      returnedRate: 0,
      cancelledRate: 0,
      declinedRate: 0,
    })
  })

  it('issue 12: reports a dedicated returnedRate — confirmed real bug fixed: a returned order was already in the resolvedCount denominator but had no rate of its own anywhere, so the four other rates silently summed to less than 100%', () => {
    const orders = [
      makeOrder({ deliveryStatus: 'delivered' }),
      makeOrder({ deliveryStatus: 'returned' }),
      makeOrder({ deliveryStatus: 'returned' }),
      makeOrder({ deliveryStatus: 'refused' }),
    ]
    const rates = computeRates(orders)
    expect(rates.resolvedCount).toBe(4)
    expect(rates.returnedRate).toBeCloseTo(0.5)
    const total = rates.deliveredRate + rates.refusedRate + rates.returnedRate + rates.cancelledRate + rates.declinedRate
    expect(total).toBeCloseTo(1)
  })

  it('returns zero rates when every order is still unresolved (no resolved denominator available)', () => {
    const rates = computeRates([makeOrder({ deliveryStatus: 'new' }), makeOrder({ deliveryStatus: 'shipped' })])
    expect(rates.resolvedCount).toBe(0)
    expect(rates.unresolvedCount).toBe(2)
    expect(rates.deliveredRate).toBe(0)
  })

  it('a declined-confirmation order counts as RESOLVED (not unresolved), even while deliveryStatus is still "new" — confirmed real bug fixed', () => {
    const declined = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'new' })
    const stillPending = makeOrder({ confirmationStatus: 'pending', deliveryStatus: 'new' })
    const rates = computeRates([declined, stillPending])
    expect(rates.resolvedCount).toBe(1) // only the declined one
    expect(rates.unresolvedCount).toBe(1) // only the genuinely pending one
    expect(rates.declinedRate).toBe(1) // 1 of the 1 resolved orders
  })

  it('a delivery failure (refused) and a declined confirmation are reported as two distinct rates, never blended together', () => {
    const refused = makeOrder({ confirmationStatus: 'confirmed', deliveryStatus: 'refused' })
    const declined = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'new' })
    const rates = computeRates([refused, declined])
    expect(rates.resolvedCount).toBe(2)
    expect(rates.refusedRate).toBe(0.5)
    expect(rates.declinedRate).toBe(0.5)
  })

  it('a delivered order counts toward deliveredRate, not declinedRate, even if its confirmationStatus is later "declined"', () => {
    const deliveredDespiteDeclined = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'delivered' })
    const rates = computeRates([deliveredDespiteDeclined])
    expect(rates.deliveredRate).toBe(1)
    expect(rates.declinedRate).toBe(0)
  })

  it('aggregates product profitability and ranks the most profitable first', () => {
    const orders = [
      makeOrder({ items: [{ productId: null, name: 'Robe', unitSellingPrice: 5000, unitCost: 2000, quantity: 2 }] }),
      makeOrder({ items: [{ productId: null, name: 'Sac', unitSellingPrice: 3000, unitCost: 2800, quantity: 1 }] }),
    ]
    const result = productProfitability(orders)
    expect(result[0].key).toBe('Robe')
    expect(result[0].profit).toBe(6000) // (5000-2000)*2
    expect(result[1].key).toBe('Sac')
    expect(result[1].profit).toBe(200)
  })

  it('excludes cancelled orders from product profitability', () => {
    const orders = [makeOrder({ deliveryStatus: 'cancelled' })]
    expect(productProfitability(orders)).toEqual([])
  })

  it('excludes refused and returned orders from product profitability — confirmed real bug fixed (a failed delivery is not part of the active sales pipeline)', () => {
    const orders = [makeOrder({ deliveryStatus: 'refused' }), makeOrder({ deliveryStatus: 'returned' })]
    expect(productProfitability(orders)).toEqual([])
  })

  it('a refused order never inflates an active product\'s profit ranking when mixed with a genuinely active order', () => {
    const active = makeOrder({
      deliveryStatus: 'new',
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 5000, unitCost: 2000, quantity: 1 }],
    })
    const refused = makeOrder({
      deliveryStatus: 'refused',
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 5000, unitCost: 2000, quantity: 1 }],
    })
    const result = productProfitability([active, refused])
    expect(result).toHaveLength(1)
    expect(result[0].profit).toBe(3000) // only the active order's margin (5000-2000) — the refused one contributes nothing
  })

  it('excludes refused and returned orders from area profitability', () => {
    const orders = [makeOrder({ deliveryStatus: 'refused' }), makeOrder({ deliveryStatus: 'returned' })]
    expect(areaProfitability(orders)).toEqual([])
  })

  it('excludes refused and returned orders from source revenue', () => {
    const orders = [makeOrder({ deliveryStatus: 'refused' }), makeOrder({ deliveryStatus: 'returned' })]
    expect(sourceRevenue(orders)).toEqual([])
  })

  it('excludes an order with a DECLINED confirmation from product/area/source profitability, even while deliveryStatus is still "new" (confirmed real gap fixed)', () => {
    const declined = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'new' })
    expect(productProfitability([declined])).toEqual([])
    expect(areaProfitability([declined])).toEqual([])
    expect(sourceRevenue([declined])).toEqual([])
  })

  it('includes an order with a PENDING confirmation and deliveryStatus still "new" in product/area/source profitability', () => {
    const pending = makeOrder({ confirmationStatus: 'pending', deliveryStatus: 'new' })
    expect(productProfitability([pending])).not.toEqual([])
    expect(areaProfitability([pending])).not.toEqual([])
    expect(sourceRevenue([pending])).not.toEqual([])
  })

  it('includes a CONFIRMED order with deliveryStatus "in_transit" in product/area/source profitability', () => {
    const inTransit = makeOrder({ confirmationStatus: 'confirmed', deliveryStatus: 'in_transit' })
    expect(productProfitability([inTransit])).not.toEqual([])
    expect(areaProfitability([inTransit])).not.toEqual([])
    expect(sourceRevenue([inTransit])).not.toEqual([])
  })

  it('a DELIVERED order\'s realizedMargin is unaffected by a "declined" confirmationStatus set after the fact', () => {
    const deliveredDespiteDeclined = makeOrder({ confirmationStatus: 'declined', deliveryStatus: 'delivered' })
    const result = productProfitability([deliveredDespiteDeclined])
    expect(result[0].realizedMargin).not.toBeNull()
  })

  it('ranks areas by actual profit, not by revenue — a high-revenue low-margin zone must not rank first', () => {
    const highRevenueLowMargin = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Thies', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'X', unitSellingPrice: 10000, unitCost: 9900, quantity: 1 }], // profit 100
    })
    const lowRevenueHighMargin = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'Y', unitSellingPrice: 2000, unitCost: 500, quantity: 1 }], // profit 1500
    })
    const result = areaProfitability([highRevenueLowMargin, lowRevenueHighMargin])
    expect(result[0].key).toBe('Dakar') // less revenue, but far more profit
    expect(result[0].profit).toBe(1500)
    expect(result[1].key).toBe('Thies')
    expect(result[1].profit).toBe(100)
  })

  it('computes average loss across refused/returned orders only, accounting for recovered products', () => {
    const orders = [
      makeOrder({ deliveryStatus: 'delivered' }),
      makeOrder({ deliveryStatus: 'refused', transactions: [], returnRecovery: 'lost' }), // loss = 400 (cost)
      makeOrder({ deliveryStatus: 'returned', transactions: [], returnRecovery: 'resellable' }), // loss = 0 (product kept)
    ]
    expect(averageReturnCost(orders)).toBe(200) // (400 + 0) / 2
  })

  it('computes the average order value across non-cancelled orders', () => {
    const orders = [
      makeOrder({ items: [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 1 }] }),
      makeOrder({ items: [{ productId: null, name: 'B', unitSellingPrice: 3000, unitCost: 0, quantity: 1 }] }),
      makeOrder({ deliveryStatus: 'cancelled' }),
    ]
    expect(averageOrderValue(orders)).toBe(2000) // (1000 + 3000) / 2, cancelled excluded
  })

  it('returns zero average order value (not NaN or a misleading number) when there is no data', () => {
    expect(averageOrderValue([])).toBe(0)
  })

  it('issue 11: excludes refused, returned, and declined-confirmation orders from "Panier moyen", not just cancelled ones (confirmed real bug fixed)', () => {
    const orders = [
      makeOrder({ items: [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 1 }], deliveryStatus: 'delivered' }),
      makeOrder({ items: [{ productId: null, name: 'B', unitSellingPrice: 3000, unitCost: 0, quantity: 1 }], deliveryStatus: 'new', confirmationStatus: 'confirmed' }),
      makeOrder({ deliveryStatus: 'refused' }),
      makeOrder({ deliveryStatus: 'returned' }),
      makeOrder({ deliveryStatus: 'cancelled' }),
      makeOrder({ deliveryStatus: 'new', confirmationStatus: 'declined' }),
    ]
    // Only the delivered order (1000) and the still-active, non-declined order (3000) count.
    expect(averageOrderValue(orders)).toBe(2000)
  })

  it('issue 11: a delivered order always counts toward "Panier moyen" even if confirmationStatus happens to say declined — a real completed sale is never excluded', () => {
    const orders = [makeOrder({ items: [{ productId: null, name: 'A', unitSellingPrice: 5000, unitCost: 0, quantity: 1 }], deliveryStatus: 'delivered', confirmationStatus: 'declined' })]
    expect(averageOrderValue(orders)).toBe(5000)
  })

  it('area profitability deducts operational costs (delivery/packaging/ads), not just cost of goods', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered', // an engaged-cost status
      deliveryCost: 1000,
      packagingCost: 500,
    })
    const result = areaProfitability([order])
    // Before the fix this would have been 10000 - 4000 = 6000 (ignoring the 1500 of operational costs).
    expect(result[0].profit).toBe(10000 - 4000 - 1500)
  })

  it('product profitability allocates each order\'s operational costs proportionally across its lines, as a documented estimate', () => {
    const order = makeOrder({
      items: [
        { productId: null, name: 'Cher', unitSellingPrice: 8000, unitCost: 3000, quantity: 1 }, // 80% of item revenue
        { productId: null, name: 'Bonmarche', unitSellingPrice: 2000, unitCost: 1000, quantity: 1 }, // 20% of item revenue
      ],
      deliveryStatus: 'delivered',
      deliveryCost: 1000, // to be allocated 80/20 between the two lines
    })
    const result = productProfitability([order])
    const cher = result.find((p) => p.key === 'Cher')!
    const bonmarche = result.find((p) => p.key === 'Bonmarche')!
    // Gross margin 5000, minus an 80% share of the 1000 delivery cost (800) = 4200.
    expect(cher.profit).toBe(5000 - 800)
    // Gross margin 1000, minus a 20% share (200) = 800.
    expect(bonmarche.profit).toBe(1000 - 200)
  })

  it('allocates operational costs to products even on an order that has not shipped yet — confirmed real bug fixed: used to show 0 cost here while area/source/dashboard already deducted it in full for the exact same order, a contradictory "profit" across screens', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'new', // not yet engaged — irrelevant to a pipeline PROJECTION, which always assumes full completion
      deliveryCost: 1000,
    })
    const result = productProfitability([order])
    expect(result[0].profit).toBe(10000 - 4000 - 1000)
  })

  it('1.3 — product gross margin, estimated net margin, and realized margin are reported as three distinct numbers', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      deliveryCost: 1000,
    })
    const result = productProfitability([order])
    expect(result[0].grossMargin).toBe(6000) // 10000 - 4000, ignores delivery cost entirely
    expect(result[0].profit).toBe(6000 - 1000) // estimated net margin: gross margin minus full projected costs
    expect(result[0].realizedMargin).toBe(6000 - 1000) // delivered, so realized margin is computable too
  })

  it('1.3 — reports "insufficient data" (null) realized margin for a product with no delivered orders yet, instead of inventing zero', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'new',
    })
    const result = productProfitability([order])
    expect(result[0].realizedMargin).toBeNull()
    expect(result[0].profit).toBe(6000) // the pipeline estimate is still shown — that part is not "insufficient"
  })

  it('a product sold on both a delivered and a still-pending order only counts the delivered one in realizedMargin', () => {
    const delivered = makeOrder({ items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }], deliveryStatus: 'delivered' })
    const pending = makeOrder({ items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }], deliveryStatus: 'new' })
    const result = productProfitability([delivered, pending])
    expect(result[0].realizedMargin).toBe(6000) // only the delivered order's margin
    expect(result[0].profit).toBe(12000) // the pipeline estimate includes both
  })

  it('realizedMargin deducts a non-voided refund given on a delivered single-product order (confirmed real bug fixed)', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(3000, 'partial_refund'), id: 'r1' }],
    })
    const result = productProfitability([order])
    expect(result[0].realizedMargin).toBe(6000 - 3000) // gross margin minus the refund actually given back
  })

  it('a VOIDED refund never affects realizedMargin — voiding it means it never really happened', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(3000, 'partial_refund'), id: 'r1', voidedAt: Date.now(), voidReason: 'erreur' }],
    })
    const result = productProfitability([order])
    expect(result[0].realizedMargin).toBe(6000) // same as if the refund never existed
  })

  it('a refund on a multi-product order is split between the products proportionally to their revenue share, and the parts sum back to the full refund exactly', () => {
    const order = makeOrder({
      items: [
        { productId: null, name: 'Robe', unitSellingPrice: 6000, unitCost: 2000, quantity: 1 }, // 60% of line revenue
        { productId: null, name: 'Sac', unitSellingPrice: 4000, unitCost: 1000, quantity: 1 }, // 40% of line revenue
      ],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(1000, 'partial_refund'), id: 'r1' }], // refund of 1000: split 600/400
    })
    const result = productProfitability([order])
    const robe = result.find((p) => p.key === 'Robe')!
    const sac = result.find((p) => p.key === 'Sac')!
    expect(robe.realizedMargin).toBe(6000 - 2000 - 600) // gross margin 4000, minus its 60% share of the refund
    expect(sac.realizedMargin).toBe(4000 - 1000 - 400) // gross margin 3000, minus its 40% share of the refund
    // The two allocated shares must sum back to the exact refund amount — never drifting from rounding.
    const totalAllocatedRefund = (6000 - 2000 - robe.realizedMargin!) + (4000 - 1000 - sac.realizedMargin!)
    expect(totalAllocatedRefund).toBe(1000)
  })

  it('a full refund on a delivered order can bring realizedMargin to (or below) the cost of goods, same as the order-level realizedSalesMargin rule', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(10000, 'full_refund'), id: 'r1' }],
    })
    const result = productProfitability([order])
    expect(result[0].realizedMargin).toBe(6000 - 10000) // -4000: the full sale was reversed, only the cost of goods was lost
  })
})

describe('1.4 — city/area profitability reports gross/estimated/realized margin distinctly, with "insufficient data" when nothing has been delivered yet', () => {
  it('reports null realizedMargin for a city with no delivered orders', () => {
    const order = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Thies', neighborhood: '', address: '', landmark: '' },
      deliveryStatus: 'new',
    })
    const result = areaProfitability([order])
    expect(result[0].realizedMargin).toBeNull()
  })

  it('computes a real realizedMargin once at least one order in the city has been delivered', () => {
    const order = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      deliveryCost: 500,
    })
    const result = areaProfitability([order])
    expect(result[0].realizedMargin).toBe(10000 - 4000 - 500)
    expect(result[0].grossMargin).toBe(6000)
  })

  it('a PARTIAL refund on a delivered order is deducted exactly once from the city\'s realizedMargin — verified against the hand-computed expected value, not just internal consistency', () => {
    const order = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(3000, 'partial_refund'), id: 'r1' }],
    })
    const result = areaProfitability([order])
    // 10000 (sale) - 3000 (refund) - 4000 (cost) - 0 (no operational cost here) = 3000. Deducted exactly once.
    expect(result[0].realizedMargin).toBe(3000)
  })

  it('a FULL refund on a delivered order leaves only the cost of goods as a loss for the city — same single deduction', () => {
    const order = makeOrder({
      customerSnapshot: { name: '', phone: '', city: 'Dakar', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(10000, 'full_refund'), id: 'r1' }],
    })
    const result = areaProfitability([order])
    expect(result[0].realizedMargin).toBe(-4000) // 10000 - 10000 - 4000
  })
})

describe('sourceRevenue — refund deduction verified against hand-computed values (matches areaProfitability and productProfitability exactly)', () => {
  it('a PARTIAL refund on a delivered order is deducted exactly once from the source\'s realizedMargin', () => {
    const order = makeOrder({
      source: 'Instagram',
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(3000, 'partial_refund'), id: 'r1' }],
    })
    const result = sourceRevenue([order])
    expect(result[0].realizedMargin).toBe(3000)
  })

  it('a FULL refund on a delivered order leaves only the cost of goods as a loss for the source', () => {
    const order = makeOrder({
      source: 'Instagram',
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      transactions: [tx(10000), { ...tx(10000, 'full_refund'), id: 'r1' }],
    })
    const result = sourceRevenue([order])
    expect(result[0].realizedMargin).toBe(-4000)
  })
})

describe('productProfitability — allocated costs must sum back to the real order cost exactly (dinero.js allocate())', () => {
  it('three equal-revenue lines sharing a 100-unit delivery cost: the three allocated shares sum to exactly 100, not 99', () => {
    // Reproduces a real bug found during the "reuse existing libraries" audit: naive
    // Math.round(cost * share) per line, with three equal thirds, used to give 33+33+33=99 —
    // a 1-unit drift from the real order cost. dinero.js's allocate() (largest-remainder method)
    // distributes the remainder correctly instead.
    const order = makeOrder({
      items: [
        { productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 1 },
        { productId: null, name: 'B', unitSellingPrice: 1000, unitCost: 0, quantity: 1 },
        { productId: null, name: 'C', unitSellingPrice: 1000, unitCost: 0, quantity: 1 },
      ],
      deliveryStatus: 'delivered',
      deliveryCost: 100,
    })
    const result = productProfitability([order])
    const totalAllocated = result.reduce((sum, p) => sum + (3000 / 3 - p.profit), 0) // each line's gross margin (1000) minus its remaining profit = its allocated cost share
    expect(totalAllocated).toBe(100) // must reconcile exactly with the real 100-unit cost — never 99 or 101
  })

  it('allocates nothing (0, not NaN or a crash) when every line has zero revenue to split by', () => {
    const order = makeOrder({
      items: [{ productId: null, name: 'Gratuit', unitSellingPrice: 0, unitCost: 0, quantity: 1 }],
      deliveryStatus: 'delivered',
      deliveryCost: 500,
    })
    const result = productProfitability([order])
    expect(Number.isFinite(result[0].profit)).toBe(true)
    expect(result[0].profit).toBe(-500) // the whole cost falls on the only line there is
  })
})

describe('issue 8 — the same order must report the exact same "profit" across product/area/source rankings and the dashboard, never a contradictory number', () => {
  it('a single-product, not-yet-shipped order\'s profit matches estimatedNetProfit() across product, city, and source views', () => {
    const order = makeOrder({
      source: 'Instagram',
      customerSnapshot: { name: '', phone: '', city: 'Abidjan', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'new', // not engaged yet — must not matter for this projection
      deliveryCost: 700,
      packagingCost: 300,
      advertisingAllocation: 200,
      additionalExpenses: 100,
      transactions: [],
    })
    const expected = estimatedNetProfit(order)

    const product = productProfitability([order])
    const area = areaProfitability([order])
    const source = sourceRevenue([order])

    expect(product[0].profit).toBe(expected)
    expect(area[0].profit).toBe(expected)
    expect(source[0].profit).toBe(expected)
  })

  it('confirmed real gap fixed: a BILLED DELIVERY FEE must also be included in productProfitability\'s profit, matching estimatedNetProfit/area/source — it used to build its profit from itemsTotal only, silently dropping deliveryFeeCharged', () => {
    const order = makeOrder({
      source: 'Instagram',
      customerSnapshot: { name: '', phone: '', city: 'Abidjan', neighborhood: '', address: '', landmark: '' },
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'new',
      deliveryFeeCharged: 1500, // billed to the customer — revenue, not a cost
      deliveryCost: 700, // paid to the courier — a cost
      transactions: [],
    })
    const expected = estimatedNetProfit(order) // = 10000 + 1500 - 4000 - 700 = 6800
    expect(expected).toBe(6800)

    const product = productProfitability([order])
    const area = areaProfitability([order])
    const source = sourceRevenue([order])

    expect(product[0].profit).toBe(expected)
    expect(area[0].profit).toBe(expected)
    expect(source[0].profit).toBe(expected)
  })

  it('a multi-product delivered order with a partial refund: the per-product realizedMargin shares sum to the same total as area/source realizedMargin', () => {
    const order = makeOrder({
      source: 'Facebook',
      customerSnapshot: { name: '', phone: '', city: 'Cotonou', neighborhood: '', address: '', landmark: '' },
      items: [
        { productId: null, name: 'Robe', unitSellingPrice: 6000, unitCost: 2000, quantity: 1 },
        { productId: null, name: 'Sac', unitSellingPrice: 4000, unitCost: 1000, quantity: 1 },
      ],
      deliveryStatus: 'delivered',
      deliveryCost: 500,
      transactions: [tx(10000), { ...tx(1000, 'partial_refund'), id: 'r1' }],
    })
    const expectedTotal = order.items.reduce((sum, item) => sum + (item.unitSellingPrice - item.unitCost) * item.quantity, 0) - 500 - 1000

    const product = productProfitability([order])
    const productTotal = product.reduce((sum, p) => sum + (p.realizedMargin ?? 0), 0)
    const area = areaProfitability([order])
    const source = sourceRevenue([order])

    expect(productTotal).toBe(expectedTotal)
    expect(area[0].realizedMargin).toBe(expectedTotal)
    expect(source[0].realizedMargin).toBe(expectedTotal)
  })
})

describe('sourceRevenue — distinguishes real (delivered-only) results from the pipeline projection', () => {
  it('reports null realizedMargin for a source with no delivered orders — never an invented 0', () => {
    const order = makeOrder({ source: 'tiktok', deliveryStatus: 'new' })
    const result = sourceRevenue([order])
    expect(result[0].realizedMargin).toBeNull()
    expect(result[0].profit).not.toBeNull() // the pipeline estimate is still shown — only the "real" figure is withheld
  })

  it('computes a real realizedMargin once a source has at least one delivered order', () => {
    const order = makeOrder({
      source: 'whatsapp',
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
      deliveryCost: 500,
    })
    const result = sourceRevenue([order])
    expect(result[0].realizedMargin).toBe(10000 - 4000 - 500)
  })

  it('a pending order from a source never inflates that source\'s realized margin — only its projection', () => {
    const delivered = makeOrder({
      source: 'instagram',
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'delivered',
    })
    const pending = makeOrder({
      source: 'instagram',
      items: [{ productId: null, name: 'B', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
      deliveryStatus: 'new',
    })
    const result = sourceRevenue([delivered, pending])
    expect(result[0].realizedMargin).toBe(6000) // only the delivered order's margin
    expect(result[0].profit).toBe(12000) // the pipeline estimate includes both
  })
})
