import { generateId } from './id'
import { derivePaymentStatus } from './paymentStatus'
import { outstandingAmount } from './profitability'
import {
  BackupCounterSchema,
  CustomerSchema,
  DeliveryZonePricingSchema,
  ExpenseSchema,
  OrderSchema,
  OrderStatusChangeSchema,
  ProductSchema,
  SettingsSchema,
} from './schemas'
import { isActiveTransaction, validateTransaction } from './transactions'
import type { Customer, DeliveryZonePricing, Expense, Order, OrderStatusChange, Product, Settings } from './types'
import type * as z from 'zod/mini'

export interface BackupCounter {
  name: string
  value: number
}

export interface BackupFile {
  version: 3
  exportedAt: number
  settings: Settings
  customers: Customer[]
  products: Product[]
  orders: Order[]
  counters: BackupCounter[]
  expenses: Expense[]
  deliveryZonePricing: DeliveryZonePricing[]
  orderStatusHistory: OrderStatusChange[]
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isValidBackupFile(data: unknown): data is BackupFile {
  if (!isPlainObject(data)) return false
  if (data.version !== 3) return false
  if (typeof data.exportedAt !== 'number') return false
  if (!isPlainObject(data.settings)) return false
  if (!Array.isArray(data.customers) || !data.customers.every(isPlainObject)) return false
  if (!Array.isArray(data.products) || !data.products.every(isPlainObject)) return false
  if (!Array.isArray(data.counters) || !data.counters.every(isPlainObject)) return false
  if (!Array.isArray(data.expenses) || !data.expenses.every(isPlainObject)) return false
  if (!Array.isArray(data.deliveryZonePricing) || !data.deliveryZonePricing.every(isPlainObject)) return false
  if (!Array.isArray(data.orderStatusHistory) || !data.orderStatusHistory.every(isPlainObject)) return false
  if (!Array.isArray(data.orders) || !data.orders.every(isValidOrderShape)) return false
  return true
}

function isValidOrderShape(value: unknown): boolean {
  if (!isPlainObject(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.orderNumber === 'number' &&
    Array.isArray(value.items) &&
    Array.isArray(value.transactions) &&
    typeof value.currencyCode === 'string'
  )
}

function looksLikeLegacyV1Order(value: unknown): value is Record<string, unknown> {
  if (!isPlainObject(value)) return false
  return typeof value.id === 'string' && typeof value.orderNumber === 'number' && Array.isArray(value.items)
}

/**
 * Backup files exported before the v2 transaction-history/currency-per-order model (version 1:
 * no `transactions`, no `currencyCode`, no `counters` table at all) must still be restorable —
 * losing the ability to restore someone's own past backup would be worse than not having this
 * migration. Returns null if `data` doesn't look like a recognizable backup of version 1.
 */
export function migrateLegacyBackup(data: unknown): BackupFile | null {
  if (!isPlainObject(data)) return null
  if (data.version !== 1) return null
  if (!isPlainObject(data.settings)) return null
  if (!Array.isArray(data.customers) || !data.customers.every(isPlainObject)) return null
  if (!Array.isArray(data.products) || !data.products.every(isPlainObject)) return null
  if (!Array.isArray(data.orders) || !data.orders.every(looksLikeLegacyV1Order)) return null

  const settings = data.settings as Record<string, unknown>
  const fallbackCurrency = typeof settings.currencyCode === 'string' ? settings.currencyCode : 'XOF'

  const migratedOrders = (data.orders as Record<string, unknown>[]).map((order) => {
    const legacyAmountCollected = typeof order.amountCollected === 'number' ? order.amountCollected : 0
    const migrated = { ...order }
    delete migrated.amountCollected
    migrated.currencyCode = typeof order.currencyCode === 'string' ? order.currencyCode : fallbackCurrency
    migrated.deliveryFeeCharged = typeof order.deliveryFeeCharged === 'number' ? order.deliveryFeeCharged : 0
    migrated.returnRecovery = order.returnRecovery ?? null
    migrated.transactions =
      legacyAmountCollected > 0
        ? [
            {
              id: generateId(),
              type: 'payment',
              amount: legacyAmountCollected,
              date: typeof order.updatedAt === 'number' ? order.updatedAt : typeof order.createdAt === 'number' ? order.createdAt : Date.now(),
              method: typeof order.paymentMethod === 'string' ? order.paymentMethod : '',
              reference: '',
              voidedAt: null,
              voidReason: '',
            },
          ]
        : []
    return backfillOrder(migrated, fallbackCurrency) as unknown as Order
  })

  // v1 backups never had a `counters` table — reconstruct a safe value from the highest order
  // number present, so the next order created after restoring can't collide with a restored one.
  const highestOrderNumber = migratedOrders.reduce((max, order) => Math.max(max, order.orderNumber), 0)

  const migrated: BackupFile = {
    version: 3,
    exportedAt: typeof data.exportedAt === 'number' ? data.exportedAt : Date.now(),
    settings: backfillSettings(settings) as unknown as Settings,
    customers: (data.customers as Record<string, unknown>[]).map(migrateLegacyCustomer) as unknown as Customer[],
    products: (data.products as Record<string, unknown>[]).map((product) => migrateLegacyProduct(product, fallbackCurrency)) as unknown as Product[],
    orders: migratedOrders,
    counters: [{ name: 'orderNumber', value: highestOrderNumber }],
    expenses: [],
    deliveryZonePricing: [],
    orderStatusHistory: [],
  }

  return isValidBackupFile(migrated) ? migrated : null
}

/**
 * Backups from the v2 era (transaction history already existed, but no country/expenses/delivery-
 * zone-pricing/status-history tables yet) just need the new tables backfilled as empty — nothing
 * about the existing data changes.
 */
export function migrateV2Backup(data: unknown): BackupFile | null {
  if (!isPlainObject(data)) return null
  if (data.version !== 2) return null
  if (!isPlainObject(data.settings)) return null
  if (!Array.isArray(data.customers) || !data.customers.every(isPlainObject)) return null
  if (!Array.isArray(data.products) || !data.products.every(isPlainObject)) return null
  if (!Array.isArray(data.counters) || !data.counters.every(isPlainObject)) return null
  if (!Array.isArray(data.orders) || !data.orders.every(isValidOrderShape)) return null

  const settings = data.settings as Record<string, unknown>
  const fallbackCurrency = typeof settings.currencyCode === 'string' ? settings.currencyCode : 'XOF'

  const migrated: BackupFile = {
    version: 3,
    exportedAt: typeof data.exportedAt === 'number' ? data.exportedAt : Date.now(),
    settings: backfillSettings(settings) as unknown as Settings,
    customers: (data.customers as Record<string, unknown>[]).map(migrateLegacyCustomer) as unknown as Customer[],
    products: (data.products as Record<string, unknown>[]).map((product) => migrateLegacyProduct(product, fallbackCurrency)) as unknown as Product[],
    orders: (data.orders as Record<string, unknown>[]).map((order) => migrateLegacyOrderTransactions(order, fallbackCurrency)) as unknown as Order[],
    counters: data.counters as unknown as BackupCounter[],
    expenses: [],
    deliveryZonePricing: [],
    orderStatusHistory: [],
  }

  return isValidBackupFile(migrated) ? migrated : null
}

/**
 * Confirmed real bug fixed: a `version: 3` file exported before v4/v5/v6/v8 existed passes the
 * shallow `isValidBackupFile` check, but was then rejected by the strict Zod schemas in
 * `findBackupIntegrityIssues` because newer fields (`uiMode`, PIN lockout fields, per-product
 * currency, `voidedAt`/`voidReason`/`reason`, zone currency...) were simply absent. Genuine historical
 * backups must stay restorable — every field added after the format was introduced is backfilled
 * here, on EVERY parse path (current format, v2 and v1 migrations).
 */
function backfillSettings(settings: Record<string, unknown>): Record<string, unknown> {
  return {
    ...settings,
    countryCode: (settings.countryCode as string | null) ?? null,
    whatsappCountryCode: (settings.whatsappCountryCode as string) ?? '',
    uiMode: (settings.uiMode as 'simple' | 'advanced') ?? 'simple',
    pinKdfIterations: (settings.pinKdfIterations as number | null) ?? null,
    pinFailedAttempts: (settings.pinFailedAttempts as number) ?? 0,
    pinLockedUntil: (settings.pinLockedUntil as number | null) ?? null,
  }
}

/** Backfills `voidedAt`/`voidReason` (added after v2) plus every later per-order field. */
function migrateLegacyOrderTransactions(order: Record<string, unknown>, fallbackCurrency: string): Record<string, unknown> {
  return backfillOrder(order, fallbackCurrency)
}

function backfillOrder(order: Record<string, unknown>, fallbackCurrency: string): Record<string, unknown> {
  const transactions = Array.isArray(order.transactions)
    ? order.transactions.map((transaction) =>
        isPlainObject(transaction)
          ? {
              ...transaction,
              voidedAt: (transaction.voidedAt as number | null | undefined) ?? null,
              voidReason: typeof transaction.voidReason === 'string' ? transaction.voidReason : '',
              // Added after `reference` existed — a restored backup predating it had its refund
              // "reason" (if any) stored in `reference`; that historical data is left exactly where
              // it was (never reinterpreted), and `reason` is simply backfilled empty.
              reason: typeof transaction.reason === 'string' ? transaction.reason : '',
            }
          : transaction,
      )
    : []
  return {
    ...order,
    transactions,
    currencyCode: typeof order.currencyCode === 'string' ? order.currencyCode : fallbackCurrency,
    deliveryFeeCharged: typeof order.deliveryFeeCharged === 'number' ? order.deliveryFeeCharged : 0,
    returnRecovery: order.returnRecovery ?? null,
    archived: typeof order.archived === 'boolean' ? order.archived : false,
  }
}

function migrateLegacyCustomer(customer: Record<string, unknown>): Record<string, unknown> {
  return {
    ...customer,
    secondPhone: typeof customer.secondPhone === 'string' ? customer.secondPhone : '',
    countryCode: (customer.countryCode as string | null) ?? null,
    landmark: typeof customer.landmark === 'string' ? customer.landmark : '',
    archived: typeof customer.archived === 'boolean' ? customer.archived : false,
  }
}

/** A product whose currency was never recorded gets the backup's own currency, flagged as assumed so the UI asks for verification. */
function migrateLegacyProduct(product: Record<string, unknown>, fallbackCurrency: string): Record<string, unknown> {
  return {
    ...product,
    packagingCost: typeof product.packagingCost === 'number' ? product.packagingCost : 0,
    currencyCode: typeof product.currencyCode === 'string' ? product.currencyCode : fallbackCurrency,
    currencyAssumed:
      typeof product.currencyAssumed === 'boolean' ? product.currencyAssumed : typeof product.currencyCode !== 'string',
  }
}

function backfillZone(zone: Record<string, unknown>, fallbackCurrency: string): Record<string, unknown> {
  return {
    ...zone,
    currencyCode: typeof zone.currencyCode === 'string' ? zone.currencyCode : fallbackCurrency,
  }
}

/** Tries the current format first, then falls back to migrating an older backup. Returns null if nothing matches. */
export function parseBackupFile(data: unknown): BackupFile | null {
  if (isValidBackupFile(data)) {
    const settings = data.settings as unknown as Record<string, unknown>
    const fallbackCurrency = typeof settings.currencyCode === 'string' ? settings.currencyCode : 'XOF'
    return {
      ...data,
      settings: backfillSettings(settings) as unknown as Settings,
      customers: data.customers.map((customer) => migrateLegacyCustomer(customer as unknown as Record<string, unknown>)) as unknown as Customer[],
      products: data.products.map((product) => migrateLegacyProduct(product as unknown as Record<string, unknown>, fallbackCurrency)) as unknown as Product[],
      orders: data.orders.map((order) => backfillOrder(order as unknown as Record<string, unknown>, fallbackCurrency)) as unknown as Order[],
      deliveryZonePricing: data.deliveryZonePricing.map((zone) => backfillZone(zone as unknown as Record<string, unknown>, fallbackCurrency)) as unknown as DeliveryZonePricing[],
    }
  }
  return migrateV2Backup(data) ?? migrateLegacyBackup(data)
}

function findDuplicateIds(items: Array<{ id: string }>): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) duplicates.add(item.id)
    seen.add(item.id)
  }
  return Array.from(duplicates)
}

/**
 * Replays an order's transaction history through the EXACT SAME `validateTransaction` rule used
 * when a transaction is first recorded (never a separately hand-written copy of those rules, which
 * could silently drift from the real ones) — a refund exceeding what was collected, a `full_refund`
 * not matching the exact remaining balance, or a `full_payment` smaller than the balance owed, are
 * all caught this way, in the order the transactions actually appear in the array (how they were
 * genuinely appended by `addTransaction`). Voided transactions are skipped entirely — "annulée"
 * means it never happened, for this purpose. Also checks `paymentStatus` itself matches what the
 * (active) transactions actually add up to — a backup can't claim "paid" while recording no payment.
 */
function findOrderFinancialIssues(order: Order): string[] {
  const issues: string[] = []
  const active = order.transactions.filter(isActiveTransaction)
  const replayed: typeof active = []
  for (const transaction of active) {
    const orderSoFar = { ...order, transactions: replayed }
    const result = validateTransaction(replayed, transaction, outstandingAmount(orderSoFar))
    if (!result.valid) {
      issues.push(`Commande #${order.orderNumber} (id ${order.id}) : transaction incohérente — ${result.error}`)
    }
    replayed.push(transaction)
  }

  const expectedPaymentStatus = derivePaymentStatus(order)
  if (order.paymentStatus !== expectedPaymentStatus) {
    issues.push(
      `Commande #${order.orderNumber} (id ${order.id}) : le statut de paiement enregistré ("${order.paymentStatus}") ne correspond pas au solde réel calculé à partir des transactions ("${expectedPaymentStatus}").`,
    )
  }

  return issues
}

/**
 * Deeper checks beyond `isValidBackupFile`'s shape validation: duplicate IDs across every table
 * (customers, products, orders, expenses, delivery-zone pricing, order-status history, and
 * transactions nested inside orders — all of which would corrupt Dexie's primary-key constraints
 * on restore), duplicate `orderNumber` values (the human-facing identifier, a separate concern from
 * the internal `id`), duplicate counter names (Dexie keys `counters` by `name`), a MISSING `orderNumber`
 * counter when the file has orders at all (not just a too-low one — `nextOrderNumber()` defaults a
 * missing counter to 0, which is just as much a collision risk as an explicit too-low value), an
 * `orderNumber` counter lower than the highest order number actually present (which would let a
 * future order reuse an existing order's number), and dangling references (an order pointing at a customer/product that
 * doesn't exist in this same file, an expense pointing at a non-existent order, or a status-history
 * entry pointing at a non-existent order) — the kind of corruption a hand-edited or
 * partially-transferred file could have. Also validates `settings` and every `counters` entry
 * through the same Zod schemas used elsewhere, since those are read directly into the database with
 * no other check, and replays every order's own transaction history (see `findOrderFinancialIssues`)
 * to catch a refund exceeding what was collected, a `full_refund`/`full_payment` not matching its
 * exact required amount, or a `paymentStatus` that doesn't match what the transactions actually add
 * up to. A backup with any of these issues must be rejected before touching the database (see
 * `restoreBackup`'s single atomic transaction in `backupRepo.ts`), never "restored anyway" with
 * silently broken links, corrupted settings, or an internally inconsistent order. Returns a list of
 * human-readable problems; empty means the file is sound.
 */
export function findBackupIntegrityIssues(data: BackupFile): string[] {
  const issues: string[] = []

  const duplicateCustomerIds = findDuplicateIds(data.customers)
  if (duplicateCustomerIds.length > 0) issues.push(`Clients en double dans le fichier (${duplicateCustomerIds.length}).`)

  const duplicateProductIds = findDuplicateIds(data.products)
  if (duplicateProductIds.length > 0) issues.push(`Produits en double dans le fichier (${duplicateProductIds.length}).`)

  const duplicateOrderIds = findDuplicateIds(data.orders)
  if (duplicateOrderIds.length > 0) issues.push(`Commandes en double dans le fichier (${duplicateOrderIds.length}).`)

  // `orderNumber` is the human-facing identifier shown as "Commande #N" — a distinct concern from
  // `id` (the internal primary key, already checked above). Two orders with different IDs but the
  // same orderNumber would be indistinguishable to the seller and corrupt anything that looks orders
  // up by number.
  const orderNumberCounts = new Map<number, number>()
  for (const order of data.orders) orderNumberCounts.set(order.orderNumber, (orderNumberCounts.get(order.orderNumber) ?? 0) + 1)
  const duplicateOrderNumbers = Array.from(orderNumberCounts.entries()).filter(([, count]) => count > 1)
  if (duplicateOrderNumbers.length > 0) {
    issues.push(`Numéros de commande en double dans le fichier (${duplicateOrderNumbers.map(([number]) => `#${number}`).join(', ')}).`)
  }

  const duplicateExpenseIds = findDuplicateIds(data.expenses)
  if (duplicateExpenseIds.length > 0) issues.push(`Dépenses en double dans le fichier (${duplicateExpenseIds.length}).`)

  const duplicateZonePricingIds = findDuplicateIds(data.deliveryZonePricing)
  if (duplicateZonePricingIds.length > 0) issues.push(`Tarifs de zone en double dans le fichier (${duplicateZonePricingIds.length}).`)

  const duplicateStatusHistoryIds = findDuplicateIds(data.orderStatusHistory)
  if (duplicateStatusHistoryIds.length > 0) {
    issues.push(`Entrées d'historique de statut en double dans le fichier (${duplicateStatusHistoryIds.length}).`)
  }

  // Transaction IDs are generated from the same ID space as every other entity and must be unique
  // across the WHOLE file, not just within one order — a duplicate here would corrupt void/refund
  // lookups (`voidTransaction` finds a transaction by ID alone) after restore.
  const allTransactions = data.orders.flatMap((order) => order.transactions)
  const duplicateTransactionIds = findDuplicateIds(allTransactions)
  if (duplicateTransactionIds.length > 0) issues.push(`Transactions en double dans le fichier (${duplicateTransactionIds.length}).`)

  // `counters` is keyed by `name` in Dexie (`counters: 'name'`, see schema.ts) — two entries with
  // the same name would silently collide on `bulkAdd`, keeping only one at random. Checked by name,
  // not by the generic `id`-based `findDuplicateIds` (a counter has no `id` field at all).
  const counterNameCounts = new Map<string, number>()
  for (const counter of data.counters) counterNameCounts.set(counter.name, (counterNameCounts.get(counter.name) ?? 0) + 1)
  const duplicateCounterNames = Array.from(counterNameCounts.entries()).filter(([, count]) => count > 1)
  if (duplicateCounterNames.length > 0) {
    issues.push(`Compteurs en double dans le fichier (${duplicateCounterNames.map(([name]) => name).join(', ')}).`)
  }

  // A restore must never make `nextOrderNumber()` able to hand out a number that's already in use —
  // if the `orderNumber` counter is lower than the highest order number actually present (e.g. a
  // corrupted file, or one hand-edited to remove the last few orders without updating the counter),
  // the very next order created after restore would collide with (or precede) an existing one.
  const highestOrderNumber = data.orders.reduce((max, order) => Math.max(max, order.orderNumber), 0)
  const orderNumberCounter = data.counters.find((counter) => counter.name === 'orderNumber')
  if (data.orders.length > 0 && !orderNumberCounter) {
    // Confirmed real gap: `db.nextOrderNumber()` defaults a missing counter to 0, so restoring a
    // file with orders but no `orderNumber` counter at all would make the very next order created
    // reuse number 1 (or whatever is already taken) — exactly the collision this check exists to
    // prevent, just via absence instead of a too-low value.
    issues.push("Le fichier contient des commandes mais aucun compteur de numéros de commande : la restauration provoquerait une réutilisation de numéro.")
  } else if (orderNumberCounter && orderNumberCounter.value < highestOrderNumber) {
    issues.push(
      `Le compteur de numéros de commande (${orderNumberCounter.value}) est inférieur au plus grand numéro de commande déjà présent dans le fichier (${highestOrderNumber}) : cela provoquerait une réutilisation de numéro après restauration.`,
    )
  }

  // Cross-field safety: the Zod schemas bound each amount individually, but two individually
  // "safe" numbers can still overflow when multiplied (price × quantity is what every total and
  // profit calculation actually uses). ItemsEditor rejects such input at the form boundary; an
  // imported backup must get the same guarantee or it could silently produce imprecise totals.
  let overflowReported = false
  for (const order of data.orders) {
    if (overflowReported) break
    for (const item of order.items) {
      if (!Number.isSafeInteger(item.unitSellingPrice * item.quantity) || !Number.isSafeInteger(item.unitCost * item.quantity)) {
        issues.push(
          `Commande #${order.orderNumber} : un montant multiplié par la quantité dépasse la limite gérée de façon fiable (Number.MAX_SAFE_INTEGER).`,
        )
        overflowReported = true
        break
      }
    }
  }

  const customerIds = new Set(data.customers.map((c) => c.id))
  const productIds = new Set(data.products.map((p) => p.id))
  const orderIds = new Set(data.orders.map((o) => o.id))

  const danglingCustomerRefs = data.orders.filter((order) => order.customerId !== null && !customerIds.has(order.customerId))
  if (danglingCustomerRefs.length > 0) {
    issues.push(`${danglingCustomerRefs.length} commande(s) référencent un client qui n'existe pas dans ce fichier.`)
  }

  const danglingProductRefs = data.orders.filter((order) => order.items.some((item) => item.productId !== null && !productIds.has(item.productId)))
  if (danglingProductRefs.length > 0) {
    issues.push(`${danglingProductRefs.length} commande(s) référencent un produit qui n'existe pas dans ce fichier.`)
  }

  const danglingOrderRefs = data.expenses.filter((expense) => expense.orderId !== null && !orderIds.has(expense.orderId))
  if (danglingOrderRefs.length > 0) {
    issues.push(`${danglingOrderRefs.length} dépense(s) référencent une commande qui n'existe pas dans ce fichier.`)
  }

  const danglingStatusHistoryRefs = data.orderStatusHistory.filter((entry) => !orderIds.has(entry.orderId))
  if (danglingStatusHistoryRefs.length > 0) {
    issues.push(`${danglingStatusHistoryRefs.length} entrée(s) d'historique de statut référencent une commande qui n'existe pas dans ce fichier.`)
  }

  // Deep, field-by-field validation (malformed currency codes, negative/non-integer amounts,
  // unknown enum values, missing required fields...) via the same Zod schemas used at every other
  // data boundary in the app — see `schemas.ts`. This replaces hand-written ad hoc checks that
  // only ever covered a couple of fields (currency code, transaction amount): a backup file can be
  // corrupted in far more ways than that, and a single shared schema per entity means a new field
  // added to `types.ts` only needs its validation rule written once, in `schemas.ts`.
  issues.push(...describeSchemaIssues('Client', data.customers, CustomerSchema))
  issues.push(...describeSchemaIssues('Produit', data.products, ProductSchema))
  issues.push(...describeSchemaIssues('Commande', data.orders, OrderSchema))
  issues.push(...describeSchemaIssues('Dépense', data.expenses, ExpenseSchema))
  issues.push(...describeSchemaIssues('Tarif de zone', data.deliveryZonePricing, DeliveryZonePricingSchema))
  issues.push(...describeSchemaIssues('Historique de statut', data.orderStatusHistory, OrderStatusChangeSchema))
  issues.push(...describeSchemaIssues('Compteur', data.counters, BackupCounterSchema))

  const settingsResult = SettingsSchema.safeParse(data.settings)
  if (!settingsResult.success) {
    const firstIssue = settingsResult.error.issues[0]
    issues.push(`Réglages invalides : ${firstIssue.path.join('.')} — ${firstIssue.message}`)
  }

  // Financial coherence of each order's own transaction history — see `findOrderFinancialIssues`.
  // Only runs on orders that are already shape-valid (schema-checked above); a structurally broken
  // order's transactions aren't worth replaying, and would just produce confusing secondary errors.
  // Capped per the same "don't produce an unreadable wall of text" rule as `describeSchemaIssues`.
  const MAX_FINANCIAL_ISSUES_REPORTED = 5
  let financialIssuesReported = 0
  for (const order of data.orders) {
    if (financialIssuesReported >= MAX_FINANCIAL_ISSUES_REPORTED) break
    if (!OrderSchema.safeParse(order).success) continue
    for (const issue of findOrderFinancialIssues(order)) {
      issues.push(issue)
      financialIssuesReported += 1
      if (financialIssuesReported >= MAX_FINANCIAL_ISSUES_REPORTED) break
    }
  }

  return issues
}

/** Runs every item of `items` through `schema`, returning one human-readable message per invalid item (capped, so one badly corrupted file doesn't produce a thousand-line error). */
function describeSchemaIssues<T>(entityLabel: string, items: T[], schema: z.ZodMiniType<T>): string[] {
  const MAX_REPORTED = 5
  const messages: string[] = []
  for (const item of items) {
    const result = schema.safeParse(item)
    if (!result.success) {
      const itemId = isPlainObject(item) && typeof item.id === 'string' ? item.id : '?'
      const firstIssue = result.error.issues[0]
      messages.push(`${entityLabel} (id ${itemId}) invalide : ${firstIssue.path.join('.')} — ${firstIssue.message}`)
      if (messages.length >= MAX_REPORTED) break
    }
  }
  return messages
}
