import { db } from './schema'
import { generateId } from '../domain/id'
import { derivePaymentStatus } from '../domain/paymentStatus'
import { isClosedForProjection, outstandingAmount } from '../domain/profitability'
import { validateTransaction, validateVoid } from '../domain/transactions'
import { DELETABLE_WITHOUT_ARCHIVING_STATUSES, REFUND_TRANSACTION_TYPES } from '../domain/types'
import type { Order, OrderStatusChange, Transaction } from '../domain/types'

const TRACKED_STATUS_FIELDS = ['deliveryStatus', 'confirmationStatus'] as const

/**
 * Plain `Date.now()` is not fine-grained enough: two status changes made in quick succession (a
 * seller tapping through "en préparation" → "expédiée" within the same millisecond, easily
 * reproducible and confirmed by test) can get the EXACT same `changedAt`, and Dexie's `sortBy` is
 * then free to return them in whatever arbitrary order the underlying index scan happened to visit
 * them — not necessarily the order they actually occurred in. This defeats the entire point of a
 * chronological status history. Guarantees every value handed out is strictly greater than the
 * previous one, even when called twice in the same millisecond, while still tracking real wall-clock
 * time (it only ever drifts forward by a millisecond or two in that pathological case — imperceptible
 * for a field whose only purpose is to be displayed as a date and sorted chronologically).
 */
let lastStatusChangeTimestamp = 0
function nextStatusChangeTimestamp(): number {
  const now = Date.now()
  lastStatusChangeTimestamp = now > lastStatusChangeTimestamp ? now : lastStatusChangeTimestamp + 1
  return lastStatusChangeTimestamp
}

export type NewOrder = Omit<Order, 'id' | 'orderNumber' | 'paymentStatus' | 'archived' | 'createdAt' | 'updatedAt'>

export async function createOrder(data: NewOrder): Promise<Order> {
  const now = Date.now()
  const orderNumber = await db.nextOrderNumber()
  const order: Order = {
    ...data,
    id: generateId(),
    orderNumber,
    paymentStatus: derivePaymentStatus(data),
    archived: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.orders.add(order)
  return order
}

export async function updateOrder(id: string, patch: Partial<NewOrder>): Promise<void> {
  // A status change and its audit entry belong to the SAME event: writing them in two separate
  // transactions could leave the order updated with no history if the second write failed.
  await db.transaction('rw', [db.orders, db.orderStatusHistory], async () => {
    const existing = await db.orders.get(id)
    if (!existing) throw new Error(`Order ${id} not found`)
    const merged = { ...existing, ...patch }
    const now = Date.now()
    const historyEntries: OrderStatusChange[] = TRACKED_STATUS_FIELDS.filter(
      (field) => field in patch && patch[field] !== existing[field],
    ).map((field) => ({
      id: generateId(),
      orderId: id,
      field,
      fromValue: existing[field],
      toValue: merged[field],
      changedAt: nextStatusChangeTimestamp(), // never ties with another entry, even across rapid consecutive calls — see its doc comment
    }))
    await db.orders.update(id, { ...patch, paymentStatus: derivePaymentStatus(merged), updatedAt: now })
    if (historyEntries.length > 0) await db.orderStatusHistory.bulkAdd(historyEntries)
  })
}

export async function listOrderStatusHistory(orderId: string): Promise<OrderStatusChange[]> {
  return db.orderStatusHistory.where('orderId').equals(orderId).sortBy('changedAt')
}

/**
 * Appends a transaction (payment or refund) to an order's history and recomputes its payment
 * status. Reads the order and validates/writes inside a single Dexie `rw` transaction — IndexedDB
 * serializes concurrent `rw` transactions on the same table, so two rapid calls (a double-tap, two
 * browser tabs, a retried request) can never both read the same pre-transaction state and both pass
 * validation against a now-stale balance (e.g. two refunds each individually valid but together
 * exceeding what was collected). Without this, the earlier read-then-write-outside-a-transaction
 * pattern had exactly that race.
 */
export async function addTransaction(orderId: string, transaction: Omit<Transaction, 'id' | 'voidedAt' | 'voidReason'>): Promise<void> {
  await db.transaction('rw', [db.orders], async () => {
    const existing = await db.orders.get(orderId)
    if (!existing) throw new Error(`Order ${orderId} not found`)
    // A closed order (refused/returned/cancelled, or a declined confirmation) has no outstanding
    // balance by design. Without this guard a "full payment" of 1 unit was accepted and the order
    // then displayed "Partiel" (1 < total) — a real, reproducible inconsistency. Only refunds may
    // still be recorded on a closed order (money genuinely given back after a failed sale).
    if (isClosedForProjection(existing) && !REFUND_TRANSACTION_TYPES.includes(transaction.type)) {
      throw new Error('Cette commande est close : aucun nouveau paiement ne peut être ajouté. Seuls les remboursements sont autorisés.')
    }
    const validation = validateTransaction(existing.transactions, transaction, outstandingAmount(existing))
    if (!validation.valid) throw new Error(validation.error)
    const transactions = [...existing.transactions, { ...transaction, id: generateId(), voidedAt: null, voidReason: '' }]
    const merged = { ...existing, transactions }
    await db.orders.update(orderId, { transactions, paymentStatus: derivePaymentStatus(merged), updatedAt: Date.now() })
  })
}

/**
 * The financial history is append-only: a mistaken transaction is never deleted. This marks it
 * `voidedAt`/`voidReason` instead — the original record (amount, date, method, reference) stays in
 * the array exactly as first entered, forever, for an auditable history. See `validateVoid` for
 * the rule that stops voiding a payment a later refund already depends on.
 */
export async function voidTransaction(orderId: string, transactionId: string, reason: string): Promise<void> {
  // Same atomicity rationale as `addTransaction` — read, validate, and write inside one `rw`
  // transaction so a concurrent refund that depends on this exact payment can't be validated
  // against a state that's about to change underneath it.
  await db.transaction('rw', [db.orders], async () => {
    const existing = await db.orders.get(orderId)
    if (!existing) throw new Error(`Order ${orderId} not found`)
    const validation = validateVoid(existing.transactions, transactionId)
    if (!validation.valid) throw new Error(validation.error)
    const now = Date.now()
    const transactions = existing.transactions.map((t) => (t.id === transactionId ? { ...t, voidedAt: now, voidReason: reason } : t))
    const merged = { ...existing, transactions }
    await db.orders.update(orderId, { transactions, paymentStatus: derivePaymentStatus(merged), updatedAt: now })
  })
}

/** Same pattern as `archiveProduct`/`archiveCustomer`: the order row stays, every financial total still counts it, it's just retired from hard deletion. */
export async function archiveOrder(id: string): Promise<void> {
  await db.orders.update(id, { archived: true, updatedAt: Date.now() })
}

/**
 * An order with any payment/refund history, any recorded status change, or any expense tied to it
 * is never hard-deleted — that would silently erase financial history (transactions), orphan an
 * `orderStatusHistory` entry, or orphan an `expense.orderId` reference, each with no trace. Cancel
 * it instead (`updateOrder(id, { deliveryStatus: 'cancelled' })`), which keeps the order and every
 * record referencing it intact.
 *
 * An order whose processing has already begun (`preparing`/`shipped`/`in_transit`) or that already
 * reached ANY final outcome (`delivered`/`refused`/`returned`/`cancelled`) represents a real event
 * even when it happens to have none of the above (e.g. a cash sale recorded with its final status
 * from the start, no status change ever logged, no expense attached) — deleting it would erase that
 * it was ever dispatched, delivered, cancelled, or failed. It's archived instead of hard-deleted,
 * never thrown as an error, since there's nothing for the seller to "undo" first. Only an order
 * still at `new`/`awaiting_confirmation`/`confirmed` (see `DELETABLE_WITHOUT_ARCHIVING_STATUSES`)
 * can be hard-deleted purely on its own merits.
 */
export async function deleteOrder(id: string): Promise<'deleted' | 'archived'> {
  const existing = await db.orders.get(id)
  if (!existing) return 'deleted'
  if (existing.transactions.length > 0) {
    throw new Error(
      "Cette commande a un historique de paiement ou de remboursement : elle ne peut pas être supprimée définitivement. Annulez-la à la place pour conserver l'historique.",
    )
  }
  const hasStatusHistory = (await db.orderStatusHistory.where('orderId').equals(id).count()) > 0
  if (hasStatusHistory) {
    throw new Error(
      "Cette commande a un historique de changement de statut : elle ne peut pas être supprimée définitivement. Annulez-la à la place pour conserver l'historique.",
    )
  }
  const hasLinkedExpense = (await db.expenses.where('orderId').equals(id).count()) > 0
  if (hasLinkedExpense) {
    throw new Error(
      "Au moins une dépense est rattachée à cette commande : elle ne peut pas être supprimée définitivement. Annulez-la à la place pour conserver l'historique.",
    )
  }
  if (!DELETABLE_WITHOUT_ARCHIVING_STATUSES.includes(existing.deliveryStatus)) {
    await archiveOrder(id)
    return 'archived'
  }
  await db.orders.delete(id)
  return 'deleted'
}

export async function getOrder(id: string): Promise<Order | undefined> {
  return db.orders.get(id)
}

export async function listOrders(): Promise<Order[]> {
  return db.orders.orderBy('createdAt').reverse().toArray()
}

export async function listOrdersByCustomer(customerId: string): Promise<Order[]> {
  return db.orders.where('customerId').equals(customerId).reverse().sortBy('createdAt')
}
