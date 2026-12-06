import * as z from 'zod/mini'
import type {
  Customer,
  DeliveryZonePricing,
  Expense,
  ExpenseCategory,
  Order,
  OrderItem,
  OrderStatusChange,
  Product,
  Settings,
  Transaction,
} from './types'

/**
 * Structural validation schemas for every entity stored in Dexie, used at data boundaries
 * (backup import, and anywhere else untrusted data enters the app) — see Priority 6 of the
 * "REUSE EXISTING OPEN-SOURCE PROJECTS" audit brief and SECURITY.md.
 *
 * Uses `zod/mini`, not regular `zod`: regular Zod's method-chaining API is not tree-shakeable (its
 * own docs say so), and this was measured directly in this project — importing regular `zod` here
 * added ~25kB gzip to the Backup screen's bundle alone. `zod/mini`'s functional `.check()` API is
 * tree-shakeable and measured at a fraction of that cost. Zod's own documentation names "a user
 * base with slow mobile connections in rural or developing areas" as precisely the case where this
 * matters — which is this app's explicit target audience (see ARCHITECTURE.md).
 *
 * Scope on purpose: these schemas check SHAPE and TYPE (is this a well-formed Customer object?
 * is this amount a finite integer?) — they do NOT, and cannot, check cross-record business rules
 * that need other records as context (e.g. "a refund must not exceed what was actually collected
 * on this specific order" needs that order's other transactions, which a static schema has no way
 * to see). Those rules stay in `transactions.ts` (`validateTransaction`) and `backup.ts`
 * (`findBackupIntegrityIssues`) — Zod complements them here, it doesn't replace them.
 *
 * Kept deliberately separate from `types.ts`: the hand-written interfaces there remain the
 * canonical compile-time types used everywhere in the app (changing that would mean rewriting
 * every file that imports from `types.ts`, for no behavioral gain).
 */

// Bounded by `Number.MAX_SAFE_INTEGER` (not just `z.int()`): confirmed real gap fixed — a double
// like 1e20 still satisfies `Number.isInteger()` (at that magnitude every representable float IS a
// whole number, since the gap between representable values is already far larger than 1), so
// without this upper bound a corrupted/crafted backup could smuggle in a monetary amount whose
// true value can no longer be represented exactly, silently producing an imprecise result
// downstream (e.g. in any sum or allocation) instead of being rejected outright.
const nonNegativeMinorUnits = z.number().check(z.int(), z.nonnegative(), z.lte(Number.MAX_SAFE_INTEGER))
const positiveMinorUnits = z.number().check(z.int(), z.positive(), z.lte(Number.MAX_SAFE_INTEGER))
const timestamp = z.number().check(z.int())
const nullableTimestamp = z.nullable(timestamp)
const currencyCode = z.string().check(z.regex(/^[A-Z]{3}$/, { message: 'Code de devise invalide' }))
const countryCode = z.nullable(z.string().check(z.length(2)))
/**
 * An imported PBKDF2 iteration count must stay within a sane range: too low would silently
 * downgrade PIN security (e.g. a backup — genuine or tampered with — restoring a PIN hash at a
 * trivially crackable cost), and an unbounded value from a corrupted or crafted file could make
 * `crypto.subtle.deriveBits` hang the phone for minutes. 10,000 is a safety margin below
 * `DEFAULT_PIN_ITERATIONS` (100,000, see `pin.ts`) — this app has never itself produced a PBKDF2
 * count below that, so anything lower is treated as corrupted/tampered, not a legitimate older
 * config (a PIN created before PBKDF2 existed at all is represented as `null`, handled separately,
 * never as a low number here). 2,000,000 is well above the highest value this app sets itself
 * (600,000, see `backupEncryption.ts`), leaving headroom for a future increase.
 */
const pbkdf2Iterations = z.number().check(z.int(), z.gte(10_000), z.lte(2_000_000))

/**
 * An order item's quantity, as read from a backup — deliberately NOT `z.int()`. Before a real bug
 * fix (see `ItemsEditor.tsx`'s `addItem`), the order form itself could save a decimal quantity
 * (e.g. "1,5" parsed straight through `Math.max(1, Number(quantity) || 1)`) — an order created that
 * way genuinely exists in some sellers' live databases today. Rejecting its backup outright would
 * make that seller's own past data unrestorable through no fault of their own, and rounding it would
 * silently rewrite a real historical order's quantity (and therefore its totals) — neither is
 * acceptable. The live form (`ItemsEditor.tsx`, `ProductFormPage.tsx`) has required a strictly
 * positive integer since that fix and continues to for every NEW entry; this schema only accepts
 * whatever already exists un-modified. Bounded by `Number.MAX_SAFE_INTEGER` so a corrupted/crafted
 * file still can't smuggle in `Infinity` or an unsafely large value.
 */
const legacyCompatibleQuantity = z.number().check(z.positive(), z.lte(Number.MAX_SAFE_INTEGER))

export const TransactionSchema = z.object({
  id: z.string().check(z.minLength(1)),
  type: z.enum(['advance', 'payment', 'full_payment', 'partial_refund', 'full_refund']),
  amount: positiveMinorUnits, // never 0 or negative — refunds are distinguished by `type`, not by sign
  date: timestamp,
  method: z.string(),
  reference: z.string(),
  reason: z.string(),
  voidedAt: nullableTimestamp,
  voidReason: z.string(),
}) satisfies z.ZodMiniType<Transaction>

export const OrderItemSchema = z.object({
  productId: z.nullable(z.string().check(z.minLength(1))),
  name: z.string().check(z.minLength(1)),
  // Strictly positive — matches `ItemsEditor`'s own form validation (`validateAmountInput(..., 'positive')`):
  // a free/zero-priced line item is not a real sale. `unitCost` stays non-negative (0 is a legitimate "no cost").
  unitSellingPrice: positiveMinorUnits,
  unitCost: nonNegativeMinorUnits,
  // See `legacyCompatibleQuantity`'s doc comment: accepts a legacy decimal quantity un-modified,
  // even though the live form requires a strictly positive integer for every new entry.
  quantity: legacyCompatibleQuantity,
}) satisfies z.ZodMiniType<OrderItem>

export const CustomerSnapshotSchema = z.object({
  name: z.string(),
  phone: z.string(),
  city: z.string(),
  neighborhood: z.string(),
  address: z.string(),
  landmark: z.string(),
})

export const CustomerSchema = z.object({
  id: z.string().check(z.minLength(1)),
  name: z.string().check(z.minLength(1)),
  phone: z.string(),
  secondPhone: z.string(),
  countryCode,
  city: z.string(),
  neighborhood: z.string(),
  address: z.string(),
  landmark: z.string(),
  notes: z.string(),
  archived: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<Customer>

export const ProductSchema = z.object({
  id: z.string().check(z.minLength(1)),
  name: z.string().check(z.minLength(1)),
  description: z.string(),
  imageDataUrl: z.nullable(z.string()),
  currencyCode,
  currencyAssumed: z.boolean(),
  purchaseCost: nonNegativeMinorUnits,
  // Strictly positive — matches `ProductFormPage`'s own form validation: a product listed for sale
  // at 0 is not a real catalog entry. `purchaseCost`/`packagingCost` stay non-negative (0 is valid).
  sellingPrice: positiveMinorUnits,
  packagingCost: nonNegativeMinorUnits,
  category: z.string(),
  // Indicative stock count — a negative quantity makes no physical sense; zero ("out of stock") is
  // valid and common. Matches `ProductFormPage`'s own `Number.isSafeInteger` check exactly, including
  // its implicit upper bound (an unsafe integer can't survive a round-trip through form state anyway).
  quantity: z.number().check(z.int(), z.nonnegative(), z.lte(Number.MAX_SAFE_INTEGER)),
  archived: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<Product>

export const OrderSchema = z.object({
  id: z.string().check(z.minLength(1)),
  // Same upper bound as every monetary field: an unsafe integer could no longer be represented
  // exactly, and `orderNumber` is the identifier shown to the seller ("Commande #N").
  orderNumber: z.number().check(z.int(), z.positive(), z.lte(Number.MAX_SAFE_INTEGER)),
  customerId: z.nullable(z.string().check(z.minLength(1))),
  customerSnapshot: CustomerSnapshotSchema,
  items: z.array(OrderItemSchema),
  source: z.string(),
  confirmationStatus: z.enum(['pending', 'confirmed', 'declined']),
  deliveryStatus: z.enum([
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
  ]),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']),
  paymentMethod: z.string(),
  /** ISO 4217-shaped (3 uppercase letters) — catches a corrupted/garbage currency code before it ever reaches the financial engine. */
  currencyCode,
  transactions: z.array(TransactionSchema),
  deliveryFeeCharged: nonNegativeMinorUnits,
  deliveryCost: nonNegativeMinorUnits,
  additionalDeliveryCosts: nonNegativeMinorUnits,
  packagingCost: nonNegativeMinorUnits,
  advertisingAllocation: nonNegativeMinorUnits,
  additionalExpenses: nonNegativeMinorUnits,
  courier: z.string(),
  dispatchDate: nullableTimestamp,
  deliveryDate: nullableTimestamp,
  returnDate: nullableTimestamp,
  refusalReason: z.string(),
  returnRecovery: z.nullable(z.enum(['resellable', 'damaged', 'lost', 'not_returned'])),
  notes: z.string(),
  archived: z.boolean(),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<Order>

const EXPENSE_CATEGORIES_TUPLE = [
  'achat_marchandises',
  'transport',
  'emballage',
  'publicite',
  'livraison',
  'communication',
  'autre',
] as const satisfies readonly ExpenseCategory[]

export const ExpenseSchema = z.object({
  id: z.string().check(z.minLength(1)),
  amount: positiveMinorUnits,
  currencyCode,
  category: z.enum(EXPENSE_CATEGORIES_TUPLE),
  date: timestamp,
  description: z.string(),
  orderId: z.nullable(z.string().check(z.minLength(1))),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<Expense>

export const DeliveryZonePricingSchema = z.object({
  id: z.string().check(z.minLength(1)),
  city: z.string(),
  neighborhood: z.string(),
  currencyCode,
  feeCharged: nonNegativeMinorUnits,
  deliveryCost: nonNegativeMinorUnits,
  courier: z.string(),
  usageCount: z.number().check(z.int(), z.nonnegative()),
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<DeliveryZonePricing>

export const OrderStatusChangeSchema = z.object({
  id: z.string().check(z.minLength(1)),
  orderId: z.string().check(z.minLength(1)),
  field: z.enum(['deliveryStatus', 'confirmationStatus']),
  fromValue: z.string(),
  toValue: z.string(),
  changedAt: timestamp,
}) satisfies z.ZodMiniType<OrderStatusChange>

export const BackupCounterSchema = z.object({
  name: z.string().check(z.minLength(1)),
  value: z.number().check(z.int(), z.nonnegative()),
})

export const SettingsSchema = z.object({
  id: z.literal(1),
  businessName: z.string(),
  countryCode,
  currencyCode,
  pinHash: z.nullable(z.string()),
  pinSalt: z.nullable(z.string()),
  pinKdfIterations: z.nullable(pbkdf2Iterations),
  pinFailedAttempts: z.number().check(z.int(), z.nonnegative()),
  pinLockedUntil: nullableTimestamp,
  orderSources: z.array(z.string()),
  paymentMethods: z.array(z.string()),
  deliveryCouriers: z.array(z.string()),
  whatsappCountryCode: z.string(),
  theme: z.enum(['light', 'dark', 'system']),
  uiMode: z.enum(['simple', 'advanced']),
  createdAt: timestamp,
  updatedAt: timestamp,
}) satisfies z.ZodMiniType<Settings>
