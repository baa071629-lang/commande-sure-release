import type { MinorUnits } from './money'

export type OrderSource = 'whatsapp' | 'instagram' | 'facebook' | 'tiktok' | string

export type ConfirmationStatus = 'pending' | 'confirmed' | 'declined'

export type DeliveryStatus =
  | 'new'
  | 'awaiting_confirmation'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'in_transit'
  | 'delivered'
  | 'refused'
  | 'returned'
  | 'cancelled'

export type PaymentStatus = 'unpaid' | 'partial' | 'paid'

export const DELIVERY_STATUS_ORDER: DeliveryStatus[] = [
  'new',
  'awaiting_confirmation',
  'confirmed',
  'preparing',
  'shipped',
  'in_transit',
  'delivered',
  'refused',
  'returned',
  'cancelled',
]

/** Delivery statuses that mean the order will not be fulfilled (used for loss calculations). */
export const FAILED_DELIVERY_STATUSES: DeliveryStatus[] = ['refused', 'returned']

/**
 * Statuses where the customer is no longer expected to pay anything further — whatever was
 * already collected stays recorded as collected, but the unpaid remainder of the order total is
 * never shown as money still owed. See FINANCIAL_RULES.md "Outstanding balance".
 */
export const CLOSED_NO_DEBT_STATUSES: DeliveryStatus[] = ['refused', 'returned', 'cancelled']

/** Delivery statuses that are neither a success nor a final failure yet — excluded from success/failure rates. */
export const UNRESOLVED_DELIVERY_STATUSES: DeliveryStatus[] = [
  'new',
  'awaiting_confirmation',
  'confirmed',
  'preparing',
  'shipped',
  'in_transit',
]

/**
 * The only statuses where an order can still be hard-deleted purely on its own merits (no
 * transaction, no status-change history, no linked expense): nothing has happened to it yet — it
 * was never dispatched, never reached a final outcome, never explicitly cancelled. The moment
 * fulfillment begins (`preparing`/`shipped`/`in_transit`) or the order reaches ANY final state
 * (`delivered`/`refused`/`returned`/`cancelled`), it represents a real event in the business's
 * history and must be archived instead — see `deleteOrder` in `ordersRepo.ts`.
 */
export const DELETABLE_WITHOUT_ARCHIVING_STATUSES: DeliveryStatus[] = ['new', 'awaiting_confirmation', 'confirmed']

export interface Customer {
  id: string
  name: string
  phone: string
  /** Optional second contact number (e.g. a relative's phone, common when ordering by proxy). */
  secondPhone: string
  /** ISO 3166-1 alpha-2 — drives phone formatting/suggestions, independent of the business's own country. */
  countryCode: string | null
  city: string
  neighborhood: string
  address: string
  /** A nearby, well-known landmark — often more useful for a courier than a formal address. */
  landmark: string
  notes: string
  /** Archived customers are hidden from lists/search by default but their orders keep a valid reference. */
  archived: boolean
  createdAt: number
  updatedAt: number
}

export interface Product {
  id: string
  name: string
  description: string
  imageDataUrl: string | null
  /**
   * The currency `purchaseCost`/`sellingPrice`/`packagingCost` are actually expressed in — NOT
   * necessarily the app's current `Settings.currencyCode`. Without this, a raw integer amount gets
   * silently re-interpreted under a different currency's decimal convention the moment the seller
   * changes their app-wide currency (e.g. 5000 meant as XOF becomes "50.00" once read back as EUR
   * cents) — a real, confirmed bug this field exists specifically to prevent. `currencyAssumed`
   * is true only for a product migrated from before this field existed, where the original currency
   * could not actually be known and a fallback (the app's currency at migration time) was guessed —
   * see `schema.ts`'s v8 migration. The seller is asked to verify those specific products once.
   */
  currencyCode: string
  currencyAssumed: boolean
  purchaseCost: MinorUnits
  sellingPrice: MinorUnits
  /**
   * Usual packaging cost for this product, copied into an order's `packagingCost` when the
   * product is added — editable per order afterwards without affecting this catalog default.
   */
  packagingCost: MinorUnits
  category: string
  /**
   * Indicative only — not a real inventory ledger (no automatic deduction on order/return).
   * Shown to the seller as a manual reminder, never presented as live stock tracking.
   * See ARCHITECTURE.md for how a real stock module would extend this later.
   */
  quantity: number
  archived: boolean
  createdAt: number
  updatedAt: number
}

export interface OrderItem {
  productId: string | null
  name: string
  unitSellingPrice: MinorUnits
  unitCost: MinorUnits
  quantity: number
}

export interface CustomerSnapshot {
  name: string
  phone: string
  city: string
  neighborhood: string
  address: string
  landmark: string
}

/**
 * One cash movement tied to an order. Replaces the old single `amountCollected`
 * number so advances, follow-up payments, and refunds can all be recorded
 * individually with their own date, method, and reference.
 */
export type TransactionType = 'advance' | 'payment' | 'full_payment' | 'partial_refund' | 'full_refund'

export const REFUND_TRANSACTION_TYPES: TransactionType[] = ['partial_refund', 'full_refund']

export interface Transaction {
  id: string
  type: TransactionType
  /** Always a positive amount — refunds are distinguished by `type`, not by sign. */
  amount: MinorUnits
  date: number
  method: string
  /** A transaction identifier (e.g. a mobile-money or bank reference number) — never conflated with `reason`. */
  reference: string
  /** Why the transaction happened (e.g. "produit défectueux" for a refund) — distinct from `reference`, which is an identifier, not an explanation. Empty string when not provided. */
  reason: string
  /**
   * The financial history is append-only: a transaction entered by mistake is never deleted, only
   * voided. `null` means the transaction is active and counts normally; a timestamp means it was
   * voided at that moment (the original `amount`/`date`/`method`/`reference` above are preserved
   * exactly as first recorded, for an auditable history — see FINANCIAL_RULES.md).
   */
  voidedAt: number | null
  /** Why it was voided. Empty string while `voidedAt` is null. */
  voidReason: string
}

/**
 * What happened to the physical product when an order was refused or returned.
 * Determines whether its purchase cost should count as a loss. `null` means
 * "not yet specified" — the UI should prompt for it rather than silently
 * assuming the worst (or the best).
 */
export type ReturnRecovery = 'resellable' | 'damaged' | 'lost' | 'not_returned' | null

export interface Order {
  id: string
  orderNumber: number
  customerId: string | null
  customerSnapshot: CustomerSnapshot
  items: OrderItem[]
  source: OrderSource
  confirmationStatus: ConfirmationStatus
  deliveryStatus: DeliveryStatus
  paymentStatus: PaymentStatus
  paymentMethod: string
  /** Snapshot of the currency this order was created in — never reinterpreted under a later global currency change. */
  currencyCode: string
  transactions: Transaction[]
  /** Billed to the customer — part of what they owe. Separate from `deliveryCost`, which is what the courier is paid. */
  deliveryFeeCharged: MinorUnits
  deliveryCost: MinorUnits
  additionalDeliveryCosts: MinorUnits
  packagingCost: MinorUnits
  advertisingAllocation: MinorUnits
  additionalExpenses: MinorUnits
  courier: string
  dispatchDate: number | null
  deliveryDate: number | null
  returnDate: number | null
  refusalReason: string
  returnRecovery: ReturnRecovery
  notes: string
  /**
   * An archived order is hidden from no financial calculation — every total, statistic and report
   * still includes it exactly as before. It only means the order was never deletable (it already
   * reached `delivered`/`refused`/`returned`, a real outcome that must never be erased) and the
   * seller chose to retire it from hard deletion. Same pattern as `Customer.archived` / `Product.archived`.
   */
  archived: boolean
  createdAt: number
  updatedAt: number
}

export interface Settings {
  id: 1
  businessName: string
  /** ISO 3166-1 alpha-2 of the seller's own country. `null` means onboarding hasn't run yet. */
  countryCode: string | null
  currencyCode: string
  pinHash: string | null
  pinSalt: string | null
  /** PBKDF2 iteration count used for `pinHash`. `null` means the hash predates PBKDF2 (a single SHA-256 digest) — see `domain/pin.ts`. */
  pinKdfIterations: number | null
  /** Persisted (not just in-memory) so restarting the app doesn't reset a lockout from repeated failed attempts. */
  pinFailedAttempts: number
  /** Timestamp until which PIN entry is locked out, or `null` when not currently locked. Persisted for the same reason. */
  pinLockedUntil: number | null
  orderSources: string[]
  paymentMethods: string[]
  deliveryCouriers: string[]
  /** Prepended to phone numbers that don't already include one when building WhatsApp links, e.g. "221" for Senegal. */
  whatsappCountryCode: string
  theme: 'light' | 'dark' | 'system'
  /** 'simple' hides advanced/rarely-needed fields (extra delivery costs, dates, ads allocation...) in forms, for non-technical sellers. 'advanced' shows everything. */
  uiMode: 'simple' | 'advanced'
  createdAt: number
  updatedAt: number
}

export type ExpenseCategory = 'achat_marchandises' | 'transport' | 'emballage' | 'publicite' | 'livraison' | 'communication' | 'autre'

/**
 * General business expenses, independent of any specific order's own cost fields (packagingCost,
 * deliveryCost, etc. on `Order`). An expense MAY reference an order for traceability/filtering
 * (`orderId`), but that order's own profitability calculation never reads this table — avoids
 * double-counting the same cost in two places.
 */
export interface Expense {
  id: string
  amount: MinorUnits
  currencyCode: string
  category: ExpenseCategory
  date: number
  description: string
  orderId: string | null
  createdAt: number
  updatedAt: number
}

/**
 * Remembers the delivery fee/courier typically used for a given city+neighborhood, so the order
 * form can suggest it instead of asking the seller to retype a figure they've already entered
 * before. Purely a suggestion — always editable per order.
 */
export interface DeliveryZonePricing {
  id: string
  city: string
  neighborhood: string
  /**
   * A tariff is identified by city + neighborhood + currency, not city + neighborhood alone — the
   * same zone can legitimately have separate remembered fees in different currencies (a business
   * selling in both XOF and EUR, for instance). Without this, recording a new order's fee for a
   * zone already remembered in another currency would silently overwrite that other currency's
   * tariff — a real, confirmed bug this field exists specifically to prevent.
   */
  currencyCode: string
  feeCharged: MinorUnits
  deliveryCost: MinorUnits
  courier: string
  usageCount: number
  updatedAt: number
}

/** One entry per meaningful status change on an order, for an auditable history. */
export interface OrderStatusChange {
  id: string
  orderId: string
  field: 'deliveryStatus' | 'confirmationStatus'
  fromValue: string
  toValue: string
  changedAt: number
}
