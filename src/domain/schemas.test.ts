import { describe, expect, it } from 'vitest'
import {
  CustomerSchema,
  ExpenseSchema,
  OrderSchema,
  ProductSchema,
  SettingsSchema,
  TransactionSchema,
} from './schemas'

function validCustomer() {
  return {
    id: 'c1',
    name: 'Awa Diop',
    phone: '771234567',
    secondPhone: '',
    countryCode: 'SN',
    city: 'Dakar',
    neighborhood: 'Plateau',
    address: '',
    landmark: '',
    notes: '',
    archived: false,
    createdAt: 0,
    updatedAt: 0,
  }
}

function validOrder() {
  return {
    id: 'o1',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
    source: 'WhatsApp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'Espèces',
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
  }
}

describe('TransactionSchema', () => {
  it('accepts a well-formed transaction', () => {
    expect(
      TransactionSchema.safeParse({ id: 't1', type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '' })
        .success,
    ).toBe(true)
  })

  it('accepts a voided transaction (the original record, preserved, with void metadata)', () => {
    expect(
      TransactionSchema.safeParse({
        id: 't1',
        type: 'payment',
        amount: 1000,
        date: 0,
        method: '',
        reference: '',
        reason: '',
        voidedAt: 123,
        voidReason: 'Erreur de saisie',
      }).success,
    ).toBe(true)
  })

  it('rejects a negative or zero amount — refunds are distinguished by type, never by sign', () => {
    expect(TransactionSchema.safeParse({ id: 't1', type: 'payment', amount: -500, date: 0, method: '', reference: '' }).success).toBe(false)
    expect(TransactionSchema.safeParse({ id: 't1', type: 'payment', amount: 0, date: 0, method: '', reference: '' }).success).toBe(false)
  })

  it('rejects an unknown transaction type', () => {
    expect(TransactionSchema.safeParse({ id: 't1', type: 'bonus', amount: 1000, date: 0, method: '', reference: '' }).success).toBe(false)
  })

  it('rejects a non-integer or non-finite amount', () => {
    expect(TransactionSchema.safeParse({ id: 't1', type: 'payment', amount: 19.5, date: 0, method: '', reference: '' }).success).toBe(false)
    expect(TransactionSchema.safeParse({ id: 't1', type: 'payment', amount: Infinity, date: 0, method: '', reference: '' }).success).toBe(false)
  })
})

describe('CustomerSchema', () => {
  it('accepts a well-formed customer', () => {
    expect(CustomerSchema.safeParse(validCustomer()).success).toBe(true)
  })

  it('rejects a customer missing a name', () => {
    const { name: _name, ...withoutName } = validCustomer()
    expect(CustomerSchema.safeParse(withoutName).success).toBe(false)
  })

  it('rejects a country code that is not exactly 2 letters', () => {
    expect(CustomerSchema.safeParse({ ...validCustomer(), countryCode: 'SEN' }).success).toBe(false)
  })

  it('accepts a null country code (not yet specified)', () => {
    expect(CustomerSchema.safeParse({ ...validCustomer(), countryCode: null }).success).toBe(true)
  })
})

describe('ProductSchema', () => {
  it('rejects a negative purchase cost or selling price', () => {
    const base = {
      id: 'p1',
      name: 'Robe',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: -100,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 5,
      archived: false,
      createdAt: 0,
      updatedAt: 0,
    }
    expect(ProductSchema.safeParse(base).success).toBe(false)
  })

  function baseProduct(overrides: Record<string, unknown> = {}) {
    return {
      id: 'p1',
      name: 'Robe',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 400,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 5,
      archived: false,
      createdAt: 0,
      updatedAt: 0,
      ...overrides,
    }
  }

  it('rejects a selling price of exactly zero — confirmed real gap fixed (matches ProductFormPage, which already requires strictly positive)', () => {
    expect(ProductSchema.safeParse(baseProduct({ sellingPrice: 0 })).success).toBe(false)
  })

  it('accepts a purchase cost of exactly zero (a free sample is a legitimate case, same as the form)', () => {
    expect(ProductSchema.safeParse(baseProduct({ purchaseCost: 0 })).success).toBe(true)
  })

  it('rejects a negative quantity — confirmed real gap fixed (the schema previously had no sign check on quantity at all)', () => {
    expect(ProductSchema.safeParse(baseProduct({ quantity: -1 })).success).toBe(false)
  })

  it('accepts a quantity of exactly zero (out of stock is a valid, common state)', () => {
    expect(ProductSchema.safeParse(baseProduct({ quantity: 0 })).success).toBe(true)
  })

  it('rejects a non-integer quantity', () => {
    expect(ProductSchema.safeParse(baseProduct({ quantity: 2.5 })).success).toBe(false)
  })

  it('rejects a selling price beyond Number.MAX_SAFE_INTEGER (issue 9: confirmed real gap fixed — a double at that magnitude still passes a plain z.int() check, since every representable float is a whole number up there, silently risking imprecise downstream totals)', () => {
    expect(ProductSchema.safeParse(baseProduct({ sellingPrice: Number.MAX_SAFE_INTEGER + 2 })).success).toBe(false)
  })

  it('accepts a selling price of exactly Number.MAX_SAFE_INTEGER', () => {
    expect(ProductSchema.safeParse(baseProduct({ sellingPrice: Number.MAX_SAFE_INTEGER })).success).toBe(true)
  })
})

describe('OrderSchema', () => {
  it('accepts a well-formed order', () => {
    expect(OrderSchema.safeParse(validOrder()).success).toBe(true)
  })

  it('rejects a malformed currency code', () => {
    expect(OrderSchema.safeParse({ ...validOrder(), currencyCode: 'oops' }).success).toBe(false)
    expect(OrderSchema.safeParse({ ...validOrder(), currencyCode: 'xof' }).success).toBe(false) // must be uppercase
  })

  it('rejects an unknown delivery status', () => {
    expect(OrderSchema.safeParse({ ...validOrder(), deliveryStatus: 'teleported' }).success).toBe(false)
  })

  it('rejects an order item with a negative price', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: -1, unitCost: 0, quantity: 1 }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })

  it('rejects an order item with a selling price of exactly zero — confirmed real gap fixed (matches ItemsEditor, which already requires strictly positive)', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 0, unitCost: 0, quantity: 1 }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })

  it('accepts an order item with a unit cost of exactly zero (a free sample line)', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 1 }]
    expect(OrderSchema.safeParse(order).success).toBe(true)
  })

  it('accepts a legacy DECIMAL order item quantity (1.5) — confirmed backward-compatibility fix: a real order saved before ItemsEditor enforced integers must stay restorable', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 1.5 }]
    expect(OrderSchema.safeParse(order).success).toBe(true)
  })

  it('accepts a legacy DECIMAL order item quantity of 2.75 the same way', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 2.75 }]
    expect(OrderSchema.safeParse(order).success).toBe(true)
  })

  it('still rejects a zero or negative order item quantity, decimal or not', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: 0 }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: -1.5 }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })

  it('rejects an order item quantity exceeding Number.MAX_SAFE_INTEGER', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: Number.MAX_SAFE_INTEGER + 1000 }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })

  it('rejects Infinity and NaN as an order item quantity', () => {
    const order = validOrder()
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: Infinity }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
    order.items = [{ productId: null, name: 'A', unitSellingPrice: 1000, unitCost: 0, quantity: NaN }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })

  it('rejects an order containing an invalid transaction (negative amount)', () => {
    const order = validOrder()
    ;(order as { transactions: unknown[] }).transactions = [{ id: 't1', type: 'payment', amount: -5, date: 0, method: '', reference: '' }]
    expect(OrderSchema.safeParse(order).success).toBe(false)
  })
})

describe('ExpenseSchema', () => {
  it('rejects an unknown expense category', () => {
    expect(
      ExpenseSchema.safeParse({
        id: 'e1',
        amount: 1000,
        currencyCode: 'XOF',
        category: 'yacht',
        date: 0,
        description: '',
        orderId: null,
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(false)
  })
})

describe('SettingsSchema', () => {
  it('accepts the real default settings shape', () => {
    expect(
      SettingsSchema.safeParse({
        id: 1,
        businessName: '',
        countryCode: null,
        currencyCode: 'XOF',
        pinHash: null,
        pinSalt: null,
        pinKdfIterations: null,
        pinFailedAttempts: 0,
        pinLockedUntil: null,
        orderSources: ['WhatsApp'],
        paymentMethods: ['Espèces'],
        deliveryCouriers: [],
        whatsappCountryCode: '',
        theme: 'system',
        uiMode: 'simple',
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(true)
  })

  it('rejects an id other than 1 (the Settings table only ever has one row)', () => {
    expect(
      SettingsSchema.safeParse({
        id: 2,
        businessName: '',
        countryCode: null,
        currencyCode: 'XOF',
        pinHash: null,
        pinSalt: null,
        pinKdfIterations: null,
        pinFailedAttempts: 0,
        pinLockedUntil: null,
        orderSources: [],
        paymentMethods: [],
        deliveryCouriers: [],
        whatsappCountryCode: '',
        theme: 'system',
        uiMode: 'simple',
        createdAt: 0,
        updatedAt: 0,
      }).success,
    ).toBe(false)
  })

  function settingsWith(pinKdfIterations: number | null) {
    return {
      id: 1,
      businessName: '',
      countryCode: null,
      currencyCode: 'XOF',
      pinHash: null,
      pinSalt: null,
      pinKdfIterations,
      pinFailedAttempts: 0,
      pinLockedUntil: null,
      orderSources: [],
      paymentMethods: [],
      deliveryCouriers: [],
      whatsappCountryCode: '',
      theme: 'system' as const,
      uiMode: 'simple' as const,
      createdAt: 0,
      updatedAt: 0,
    }
  }

  it('rejects an implausibly low pinKdfIterations — a backup must not be able to silently downgrade PIN security (confirmed real gap fixed)', () => {
    expect(SettingsSchema.safeParse(settingsWith(100)).success).toBe(false)
  })

  it('rejects an absurdly high pinKdfIterations that could hang the phone deriving it', () => {
    expect(SettingsSchema.safeParse(settingsWith(50_000_000)).success).toBe(false)
  })

  it('accepts null (a PIN predating PBKDF2 entirely) and a realistic PBKDF2 iteration count', () => {
    expect(SettingsSchema.safeParse(settingsWith(null)).success).toBe(true)
    expect(SettingsSchema.safeParse(settingsWith(100_000)).success).toBe(true)
  })
})
