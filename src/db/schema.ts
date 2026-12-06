import Dexie, { type EntityTable } from 'dexie'
import type { Customer, DeliveryZonePricing, Expense, Order, OrderStatusChange, Product, Settings } from '../domain/types'

export interface Counter {
  name: string
  value: number
}

export class AppDatabase extends Dexie {
  settings!: EntityTable<Settings, 'id'>
  customers!: EntityTable<Customer, 'id'>
  products!: EntityTable<Product, 'id'>
  orders!: EntityTable<Order, 'id'>
  counters!: EntityTable<Counter, 'name'>
  expenses!: EntityTable<Expense, 'id'>
  deliveryZonePricing!: EntityTable<DeliveryZonePricing, 'id'>
  orderStatusHistory!: EntityTable<OrderStatusChange, 'id'>

  constructor() {
    super('CommandeSureDB')
    this.version(1).stores({
      settings: 'id',
      customers: 'id, name, phone, createdAt',
      products: 'id, name, category, archived, createdAt',
      orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
      counters: 'name',
    })

    // v2: transaction history replaces the single `amountCollected` number, orders get a
    // currency snapshot and a separate `deliveryFeeCharged`, customers gain `archived`.
    // Existing orders are migrated in place so no historical data is lost.
    this.version(2)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
        counters: 'name',
      })
      .upgrade(async (tx) => {
        const settingsRow = await tx.table('settings').get(1)
        const fallbackCurrency = settingsRow?.currencyCode ?? 'XOF'

        await tx
          .table('settings')
          .toCollection()
          .modify((row) => {
            if (row.whatsappCountryCode === undefined) row.whatsappCountryCode = ''
          })

        await tx
          .table('customers')
          .toCollection()
          .modify((customer) => {
            if (customer.archived === undefined) customer.archived = false
          })

        await tx
          .table('orders')
          .toCollection()
          .modify((order) => {
            order.currencyCode = fallbackCurrency
            order.deliveryFeeCharged = 0
            order.returnRecovery = null
            const legacyAmountCollected = typeof order.amountCollected === 'number' ? order.amountCollected : 0
            order.transactions =
              legacyAmountCollected > 0
                ? [
                    {
                      id: crypto.randomUUID(),
                      type: 'payment',
                      amount: legacyAmountCollected,
                      date: order.updatedAt ?? order.createdAt ?? Date.now(),
                      method: order.paymentMethod ?? '',
                      reference: '',
                      voidedAt: null,
                      voidReason: '',
                    },
                  ]
                : []
            delete order.amountCollected
          })
      })

    // v3: country-driven setup (Settings.countryCode), richer customer contact fields,
    // per-product packaging cost, general expenses, remembered delivery-zone pricing, and an
    // order status change history. All additive — every existing row gets safe defaults.
    this.version(3)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((row) => {
            if (row.countryCode === undefined) row.countryCode = null
          })

        await tx
          .table('customers')
          .toCollection()
          .modify((customer) => {
            if (customer.secondPhone === undefined) customer.secondPhone = ''
            if (customer.countryCode === undefined) customer.countryCode = null
            if (customer.landmark === undefined) customer.landmark = ''
          })

        await tx
          .table('products')
          .toCollection()
          .modify((product) => {
            if (product.packagingCost === undefined) product.packagingCost = 0
          })
      })

    // v4: simple/advanced UI mode preference. Defaults to 'simple' so existing sellers get the
    // less overwhelming form layout unless they explicitly switch to 'advanced' in Settings.
    this.version(4)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((row) => {
            if (row.uiMode === undefined) row.uiMode = 'simple'
          })
      })

    // v5: PIN hashing moves from a single SHA-256 digest to PBKDF2, and failed-attempt lockout
    // moves from in-memory React state to persisted settings (so restarting the app can't bypass
    // it). Existing PIN hashes keep working via the legacy verification path (`pinKdfIterations:
    // null`) and are transparently upgraded to PBKDF2 the next time that PIN is entered correctly.
    this.version(5)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('settings')
          .toCollection()
          .modify((row) => {
            if (row.pinKdfIterations === undefined) row.pinKdfIterations = null
            if (row.pinFailedAttempts === undefined) row.pinFailedAttempts = 0
            if (row.pinLockedUntil === undefined) row.pinLockedUntil = null
          })
      })

    // v6: the payment history becomes append-only — correcting a mistaken transaction now voids it
    // (`voidedAt`/`voidReason`) instead of deleting it, so the original record is never lost. Every
    // transaction that already exists predates this and was never voided, so it's backfilled as
    // active (`voidedAt: null`) — never touching its amount/date/method/reference.
    this.version(6)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('orders')
          .toCollection()
          .modify((order) => {
            if (!Array.isArray(order.transactions)) return
            for (const transaction of order.transactions) {
              if (transaction.voidedAt === undefined) transaction.voidedAt = null
              if (transaction.voidReason === undefined) transaction.voidReason = ''
            }
          })
      })

    // v7: orders gain `archived` (same pattern as customers/products) — the alternative to hard
    // deletion for an order that already reached a real, final outcome (delivered/refused/returned)
    // and has no transaction/status-history/expense tying it down otherwise. Every existing order
    // predates this field and was never archived.
    this.version(7)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, archived, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('orders')
          .toCollection()
          .modify((order) => {
            if (order.archived === undefined) order.archived = false
          })
      })

    // v8: products and delivery-zone tariffs gain `currencyCode` — a raw integer cost/price/fee has
    // no currency of its own, so without this field it was silently re-interpreted under whatever
    // currency happened to be selected app-wide at the moment it was displayed, a real bug (see
    // `types.ts`'s `Product.currencyCode` doc comment). Every existing row predates this field and
    // its TRUE original currency cannot actually be known at migration time — the app's current
    // currency setting is used as the best-effort fallback (the overwhelming majority of sellers
    // have only ever used one currency), and `currencyAssumed: true` marks a product whose currency
    // was guessed this way rather than ever explicitly confirmed, so the UI can ask the seller to
    // verify it once (see `CatalogPage.tsx`). Delivery-zone tariffs get the same fallback without a
    // separate flag — a lower-stakes remembered suggestion, not a financial ledger entry.
    this.version(8)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, currencyCode, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, archived, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood, currencyCode',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        const settingsRow = await tx.table('settings').get(1)
        const fallbackCurrency = settingsRow?.currencyCode ?? 'XOF'

        await tx
          .table('products')
          .toCollection()
          .modify((product) => {
            if (product.currencyCode === undefined) {
              product.currencyCode = fallbackCurrency
              product.currencyAssumed = true
            }
          })

        await tx
          .table('deliveryZonePricing')
          .toCollection()
          .modify((zone) => {
            if (zone.currencyCode === undefined) zone.currencyCode = fallbackCurrency
          })
      })

    // v9: transactions gain `reason` — distinct from `reference` (a transaction identifier, e.g. a
    // mobile-money reference number). A refund's reason ("produit défectueux") is not an identifier
    // and was being written into `reference`, conflating the two. Every existing transaction
    // predates this field and is backfilled with an empty reason — no data is reinterpreted, since
    // `reference` itself is left untouched.
    this.version(9)
      .stores({
        settings: 'id',
        customers: 'id, name, phone, archived, createdAt',
        products: 'id, name, category, archived, currencyCode, createdAt',
        orders: 'id, orderNumber, customerId, deliveryStatus, paymentStatus, confirmationStatus, source, archived, createdAt',
        counters: 'name',
        expenses: 'id, category, date, orderId',
        deliveryZonePricing: 'id, city, neighborhood, currencyCode',
        orderStatusHistory: 'id, orderId, changedAt',
      })
      .upgrade(async (tx) => {
        await tx
          .table('orders')
          .toCollection()
          .modify((order) => {
            if (!Array.isArray(order.transactions)) return
            for (const transaction of order.transactions) {
              if (transaction.reason === undefined) transaction.reason = ''
            }
          })
      })
  }

  /** Atomically returns the next sequential order number, starting at 1. */
  async nextOrderNumber(): Promise<number> {
    return this.transaction('rw', this.counters, async () => {
      const current = await this.counters.get('orderNumber')
      const next = (current?.value ?? 0) + 1
      await this.counters.put({ name: 'orderNumber', value: next })
      return next
    })
  }
}

export const db = new AppDatabase()
