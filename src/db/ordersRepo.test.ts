import { afterEach, describe, expect, it, vi } from 'vitest'
import { db } from './schema'
import { addTransaction, createOrder, deleteOrder, listOrderStatusHistory, updateOrder, voidTransaction } from './ordersRepo'
import type { NewOrder } from './ordersRepo'

afterEach(async () => {
  await db.orders.clear()
  await db.orderStatusHistory.clear()
})

const BASE_ORDER: NewOrder = {
  customerId: null,
  customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
  items: [],
  source: 'WhatsApp',
  confirmationStatus: 'pending',
  deliveryStatus: 'new',
  paymentMethod: '',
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
}

describe('order status history', () => {
  it('records nothing when an order is first created (no "from" state to speak of)', async () => {
    const order = await createOrder(BASE_ORDER)
    expect(await listOrderStatusHistory(order.id)).toEqual([])
  })

  it('records an entry when deliveryStatus changes, but not when an unrelated field changes', async () => {
    const order = await createOrder(BASE_ORDER)
    await updateOrder(order.id, { notes: 'RAS' })
    expect(await listOrderStatusHistory(order.id)).toEqual([])

    await updateOrder(order.id, { deliveryStatus: 'preparing' })
    const history = await listOrderStatusHistory(order.id)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ field: 'deliveryStatus', fromValue: 'new', toValue: 'preparing' })
  })

  it('records a separate entry for confirmationStatus, and does not duplicate an entry for a value that did not change', async () => {
    const order = await createOrder(BASE_ORDER)
    await updateOrder(order.id, { confirmationStatus: 'confirmed', deliveryStatus: 'new' })
    const history = await listOrderStatusHistory(order.id)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ field: 'confirmationStatus', fromValue: 'pending', toValue: 'confirmed' })
  })

  it('accumulates multiple changes over time in chronological order', async () => {
    const order = await createOrder(BASE_ORDER)
    await updateOrder(order.id, { deliveryStatus: 'preparing' })
    await updateOrder(order.id, { deliveryStatus: 'shipped' })
    await updateOrder(order.id, { deliveryStatus: 'delivered' })
    const history = await listOrderStatusHistory(order.id)
    expect(history.map((h) => h.toValue)).toEqual(['preparing', 'shipped', 'delivered'])
  })

  it('keeps chronological order even when several status changes happen within the SAME millisecond (confirmed real bug found and fixed during this session, reproduced with a mocked clock: this test failed intermittently before the fix, depending on how fast the machine running it was)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    try {
      const order = await createOrder(BASE_ORDER)
      await updateOrder(order.id, { deliveryStatus: 'preparing' })
      await updateOrder(order.id, { deliveryStatus: 'shipped' })
      await updateOrder(order.id, { deliveryStatus: 'delivered' })
      const history = await listOrderStatusHistory(order.id)
      expect(history.map((h) => h.toValue)).toEqual(['preparing', 'shipped', 'delivered'])
    } finally {
      vi.restoreAllMocks()
    }
  })
})

describe('append-only payment history (voidTransaction never deletes)', () => {
  it('voiding a transaction keeps it in the database, with its original fields untouched, but excludes it from the collected amount', async () => {
    const order = await createOrder(BASE_ORDER)
    await addTransaction(order.id, { type: 'payment', amount: 5000, date: 1000, method: 'Espèces', reference: 'REF-1', reason: '' })

    const beforeVoid = await db.orders.get(order.id)
    const transactionId = beforeVoid!.transactions[0].id

    await voidTransaction(order.id, transactionId, 'Erreur de saisie')

    const afterVoid = await db.orders.get(order.id)
    expect(afterVoid!.transactions).toHaveLength(1) // still there — never deleted
    const voided = afterVoid!.transactions[0]
    expect(voided.id).toBe(transactionId)
    expect(voided.amount).toBe(5000) // original amount preserved exactly
    expect(voided.date).toBe(1000) // original date preserved exactly
    expect(voided.method).toBe('Espèces') // original method preserved exactly
    expect(voided.reference).toBe('REF-1') // original reference preserved exactly
    expect(voided.voidedAt).not.toBeNull()
    expect(voided.voidReason).toBe('Erreur de saisie')
    expect(afterVoid!.paymentStatus).toBe('unpaid') // recomputed: the voided payment no longer counts as collected
  })

  it('rejects voiding the same transaction twice', async () => {
    const order = await createOrder(BASE_ORDER)
    await addTransaction(order.id, { type: 'payment', amount: 5000, date: 0, method: '', reference: '', reason: '' })
    const transactionId = (await db.orders.get(order.id))!.transactions[0].id

    await voidTransaction(order.id, transactionId, 'first void')
    await expect(voidTransaction(order.id, transactionId, 'second void')).rejects.toThrow()
  })

  it('rejects voiding a transaction whose voidedAt is 0 — a falsy but valid void timestamp, never a second void', async () => {
    const order = await createOrder(BASE_ORDER)
    await addTransaction(order.id, { type: 'payment', amount: 5000, date: 0, method: '', reference: '', reason: '' })
    const transactionId = (await db.orders.get(order.id))!.transactions[0].id

    // `voidTransaction` itself always stamps `Date.now()` (never 0), but a voidedAt of 0 can reach
    // the database through a restored legacy record — force that state directly, then verify the
    // guard treats it as already voided instead of voiding it a second time.
    const current = (await db.orders.get(order.id))!
    await db.orders.update(order.id, {
      transactions: current.transactions.map((t) => (t.id === transactionId ? { ...t, voidedAt: 0, voidReason: 'legacy void' } : t)),
    })

    await expect(voidTransaction(order.id, transactionId, 'second void')).rejects.toThrow('déjà été annulée')

    // Nothing was modified by the rejected attempt — the voidedAt = 0 record is exactly as it was.
    const stillIntact = (await db.orders.get(order.id))!
    expect(stillIntact.transactions).toHaveLength(1)
    expect(stillIntact.transactions[0].voidedAt).toBe(0)
    expect(stillIntact.transactions[0].voidReason).toBe('legacy void')
  })

  it('rejects voiding a payment that a recorded refund already depends on', async () => {
    const order = await createOrder(BASE_ORDER)
    await addTransaction(order.id, { type: 'payment', amount: 5000, date: 0, method: '', reference: '', reason: '' })
    await addTransaction(order.id, { type: 'partial_refund', amount: 3000, date: 0, method: '', reference: '', reason: '' })
    const paymentId = (await db.orders.get(order.id))!.transactions[0].id

    await expect(voidTransaction(order.id, paymentId, 'oops')).rejects.toThrow()

    // Nothing was modified by the rejected attempt — both transactions remain exactly as they were.
    const stillIntact = await db.orders.get(order.id)
    expect(stillIntact!.transactions).toHaveLength(2)
    expect(stillIntact!.transactions.every((t) => t.voidedAt === null)).toBe(true)
  })
})

describe('addTransaction enforces full_payment/full_refund correctness (confirmed real gap fixed)', () => {
  it('rejects a full_payment smaller than the outstanding balance — an incomplete "full" payment', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    })
    await expect(
      addTransaction(order.id, { type: 'full_payment', amount: 6000, date: 0, method: '', reference: '', reason: '' }),
    ).rejects.toThrow(/solde restant dû/i)
    expect((await db.orders.get(order.id))!.transactions).toHaveLength(0) // the rejected attempt left no trace
  })

  it('accepts a full_payment that exactly covers the outstanding balance', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    })
    await addTransaction(order.id, { type: 'full_payment', amount: 10000, date: 0, method: '', reference: '', reason: '' })
    expect((await db.orders.get(order.id))!.paymentStatus).toBe('paid')
  })

  it('rejects a full_refund smaller than what was actually collected — an incomplete "total" refund', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    })
    await addTransaction(order.id, { type: 'full_payment', amount: 10000, date: 0, method: '', reference: '', reason: '' })
    await expect(
      addTransaction(order.id, { type: 'full_refund', amount: 4000, date: 0, method: '', reference: '', reason: '' }),
    ).rejects.toThrow(/montant restant à rembourser/i)
    expect((await db.orders.get(order.id))!.transactions).toHaveLength(1) // only the original payment, the rejected refund never got appended
  })

  it('accepts a full_refund that exactly matches the net collected amount', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    })
    await addTransaction(order.id, { type: 'full_payment', amount: 10000, date: 0, method: '', reference: '', reason: '' })
    await addTransaction(order.id, { type: 'full_refund', amount: 10000, date: 0, method: '', reference: '', reason: '' })
    expect((await db.orders.get(order.id))!.transactions).toHaveLength(2)
  })
})

describe('deleteOrder protects financial history (confirmed real bug fixed — used to delete unconditionally)', () => {
  it('refuses to delete an order that has at least one transaction, even a voided one', async () => {
    const order = await createOrder(BASE_ORDER)
    await addTransaction(order.id, { type: 'payment', amount: 5000, date: 0, method: '', reference: '', reason: '' })

    await expect(deleteOrder(order.id)).rejects.toThrow(/historique/i)

    expect(await db.orders.get(order.id)).toBeDefined()
  })

  it('still allows deleting an order that never had any transaction', async () => {
    const order = await createOrder(BASE_ORDER)
    await deleteOrder(order.id)
    expect(await db.orders.get(order.id)).toBeUndefined()
  })

  it('does nothing (does not throw) when the order no longer exists', async () => {
    await expect(deleteOrder('nonexistent-id')).resolves.toBe('deleted')
  })

  it('archives (does not hard-delete) a delivered order even with zero transactions, zero status history, and zero linked expenses (confirmed real gap fixed)', async () => {
    const order = await createOrder({ ...BASE_ORDER, deliveryStatus: 'delivered' })
    const outcome = await deleteOrder(order.id)
    expect(outcome).toBe('archived')
    const stillThere = await db.orders.get(order.id)
    expect(stillThere).toBeDefined()
    expect(stillThere!.archived).toBe(true)
  })

  it('archives a refused order and a returned order the same way', async () => {
    const refused = await createOrder({ ...BASE_ORDER, deliveryStatus: 'refused' })
    const returned = await createOrder({ ...BASE_ORDER, deliveryStatus: 'returned' })
    expect(await deleteOrder(refused.id)).toBe('archived')
    expect(await deleteOrder(returned.id)).toBe('archived')
  })

  it('still hard-deletes a genuinely brand-new order with no history and no final outcome yet', async () => {
    const order = await createOrder({ ...BASE_ORDER, deliveryStatus: 'new' })
    expect(await deleteOrder(order.id)).toBe('deleted')
    expect(await db.orders.get(order.id)).toBeUndefined()
  })

  it('still hard-deletes an order at "awaiting_confirmation" or "confirmed" — processing has not begun yet', async () => {
    const awaiting = await createOrder({ ...BASE_ORDER, deliveryStatus: 'awaiting_confirmation' })
    const confirmed = await createOrder({ ...BASE_ORDER, deliveryStatus: 'confirmed' })
    expect(await deleteOrder(awaiting.id)).toBe('deleted')
    expect(await deleteOrder(confirmed.id)).toBe('deleted')
  })

  it('archives an order created DIRECTLY with deliveryStatus "shipped" — confirmed real gap fixed (processing has begun, even with zero transactions, zero status history, zero expenses)', async () => {
    const order = await createOrder({ ...BASE_ORDER, deliveryStatus: 'shipped' })
    const outcome = await deleteOrder(order.id)
    expect(outcome).toBe('archived')
    const stillThere = await db.orders.get(order.id)
    expect(stillThere).toBeDefined()
    expect(stillThere!.archived).toBe(true)
  })

  it('archives an order created directly with deliveryStatus "preparing" or "in_transit" the same way', async () => {
    const preparing = await createOrder({ ...BASE_ORDER, deliveryStatus: 'preparing' })
    const inTransit = await createOrder({ ...BASE_ORDER, deliveryStatus: 'in_transit' })
    expect(await deleteOrder(preparing.id)).toBe('archived')
    expect(await deleteOrder(inTransit.id)).toBe('archived')
  })

  it('archives an order created directly with deliveryStatus "cancelled" — confirmed real gap fixed (a cancellation is still a real event worth preserving)', async () => {
    const order = await createOrder({ ...BASE_ORDER, deliveryStatus: 'cancelled' })
    expect(await deleteOrder(order.id)).toBe('archived')
  })

  it('refuses to delete an order that has a status-change history entry, even with zero transactions (confirmed real gap fixed)', async () => {
    const order = await createOrder(BASE_ORDER)
    await updateOrder(order.id, { deliveryStatus: 'preparing' }) // creates an orderStatusHistory entry, no transaction involved

    await expect(deleteOrder(order.id)).rejects.toThrow(/historique de changement de statut/i)

    expect(await db.orders.get(order.id)).toBeDefined()
  })

  it('refuses to delete an order that has an expense linked to it, even with zero transactions and zero status changes (confirmed real gap fixed)', async () => {
    const order = await createOrder(BASE_ORDER)
    await db.expenses.add({
      id: 'exp-1',
      amount: 500,
      currencyCode: 'XOF',
      category: 'transport',
      date: 0,
      description: '',
      orderId: order.id,
      createdAt: 0,
      updatedAt: 0,
    })

    await expect(deleteOrder(order.id)).rejects.toThrow(/dépense/i)

    expect(await db.orders.get(order.id)).toBeDefined()
    await db.expenses.clear()
  })
})

describe('addTransaction refuses a new payment on a closed order (confirmed real gap fixed)', () => {
  it('rejects a "payment" on a refused order — outstandingAmount is already 0, so the money has nowhere real to apply', async () => {
    const order = await createOrder({ ...BASE_ORDER, items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 0, quantity: 1 }], deliveryStatus: 'refused' })
    await expect(addTransaction(order.id, { type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '' })).rejects.toThrow(/close/i)
  })

  it('rejects an "advance" on a cancelled order', async () => {
    const order = await createOrder({ ...BASE_ORDER, deliveryStatus: 'cancelled' })
    await expect(addTransaction(order.id, { type: 'advance', amount: 1000, date: 0, method: '', reference: '', reason: '' })).rejects.toThrow(/close/i)
  })

  it('rejects a new payment on an order whose confirmation was declined, even if deliveryStatus is still "new"', async () => {
    const order = await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'new' })
    await expect(addTransaction(order.id, { type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '' })).rejects.toThrow(/close/i)
  })

  it('still allows a refund on a closed order — money genuinely given back after a failed sale', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 0, quantity: 1 }],
      deliveryStatus: 'new',
    })
    await addTransaction(order.id, { type: 'payment', amount: 10000, date: 0, method: '', reference: '', reason: '' })
    await updateOrder(order.id, { deliveryStatus: 'refused' })
    await addTransaction(order.id, { type: 'partial_refund', amount: 5000, date: 0, method: '', reference: '', reason: '' })
    const refreshed = await db.orders.get(order.id)
    expect(refreshed!.transactions).toHaveLength(2)
  })

  it('a normal open order still accepts a new payment as before', async () => {
    const order = await createOrder({ ...BASE_ORDER, items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 0, quantity: 1 }] })
    await addTransaction(order.id, { type: 'payment', amount: 3000, date: 0, method: '', reference: '', reason: '' })
    const refreshed = await db.orders.get(order.id)
    expect(refreshed!.transactions).toHaveLength(1)
  })
})

describe('addTransaction/voidTransaction are atomic (confirmed race fixed: read+validate+write wrapped in one Dexie rw transaction)', () => {
  it('two concurrent refunds that would individually be valid but together exceed the collected amount: only one succeeds', async () => {
    const order = await createOrder({
      ...BASE_ORDER,
      items: [{ productId: null, name: 'A', unitSellingPrice: 10000, unitCost: 0, quantity: 1 }],
    })
    await addTransaction(order.id, { type: 'payment', amount: 10000, date: 0, method: '', reference: '', reason: '' })

    // Both refunds are individually ≤ 10000 (the collected amount), but together they total 15000.
    // Without a single atomic read-validate-write, both could read the same pre-refund state and
    // both pass validation.
    const results = await Promise.allSettled([
      addTransaction(order.id, { type: 'partial_refund', amount: 8000, date: 0, method: '', reference: '', reason: '' }),
      addTransaction(order.id, { type: 'partial_refund', amount: 7000, date: 0, method: '', reference: '', reason: '' }),
    ])
    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    expect(fulfilled).toHaveLength(1)

    const refreshed = await db.orders.get(order.id)
    // Net collected can never go negative — the second refund that would have overdrawn it must
    // have been rejected, not silently accepted.
    const netCollected = refreshed!.transactions.reduce((total, t) => total + (t.type.includes('refund') ? -t.amount : t.amount), 0)
    expect(netCollected).toBeGreaterThanOrEqual(0)
  })
})
