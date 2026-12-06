import { afterEach, describe, expect, it } from 'vitest'
import { db } from './schema'
import { createProduct, deleteProduct, listActiveProducts } from './productsRepo'
import { createOrder } from './ordersRepo'
import type { NewOrder } from './ordersRepo'

afterEach(async () => {
  await db.products.clear()
  await db.orders.clear()
})

const BASE_PRODUCT = {
  name: 'Robe wax',
  description: '',
  imageDataUrl: null,
  currencyCode: 'XOF',
  currencyAssumed: false,
  purchaseCost: 2000,
  sellingPrice: 5000,
  packagingCost: 0,
  category: '',
  quantity: 10,
  archived: false,
}

const BASE_ORDER: NewOrder = {
  customerId: null,
  customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
  items: [],
  source: 'WhatsApp',
  confirmationStatus: 'pending',
  deliveryStatus: 'delivered',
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

describe('deleteProduct archives instead of hard-deleting when a product is referenced by an order (confirmed real bug fixed)', () => {
  it('hard-deletes a product that no order has ever referenced', async () => {
    const product = await createProduct(BASE_PRODUCT)
    const outcome = await deleteProduct(product.id)
    expect(outcome).toBe('deleted')
    expect(await db.products.get(product.id)).toBeUndefined()
  })

  it('archives (does not delete) a product referenced by at least one order\'s items', async () => {
    const product = await createProduct(BASE_PRODUCT)
    await createOrder({
      ...BASE_ORDER,
      items: [{ productId: product.id, name: product.name, unitSellingPrice: 5000, unitCost: 2000, quantity: 1 }],
    })

    const outcome = await deleteProduct(product.id)
    expect(outcome).toBe('archived')

    const stillThere = await db.products.get(product.id)
    expect(stillThere).toBeDefined()
    expect(stillThere!.archived).toBe(true)
  })

  it('an archived (not deleted) product no longer appears in listActiveProducts', async () => {
    const product = await createProduct(BASE_PRODUCT)
    await createOrder({
      ...BASE_ORDER,
      items: [{ productId: product.id, name: product.name, unitSellingPrice: 5000, unitCost: 2000, quantity: 1 }],
    })
    await deleteProduct(product.id)
    const active = await listActiveProducts()
    expect(active.find((p) => p.id === product.id)).toBeUndefined()
  })

  it('does not archive a product referenced only by an unrelated order\'s items (different productId)', async () => {
    const product = await createProduct(BASE_PRODUCT)
    const otherProduct = await createProduct({ ...BASE_PRODUCT, name: 'Autre' })
    await createOrder({
      ...BASE_ORDER,
      items: [{ productId: otherProduct.id, name: 'Autre', unitSellingPrice: 1000, unitCost: 400, quantity: 1 }],
    })
    const outcome = await deleteProduct(product.id)
    expect(outcome).toBe('deleted')
  })
})
