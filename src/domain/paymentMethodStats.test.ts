import { describe, expect, it } from 'vitest'
import { mostUsedPaymentMethod } from './paymentMethodStats'
import type { Order } from './types'

function order(paymentMethod: string): Order {
  return { paymentMethod } as Order
}

describe('mostUsedPaymentMethod', () => {
  it('returns the method used most often among past orders', () => {
    const orders = [order('Espèces'), order('Mobile Money'), order('Mobile Money'), order('Mobile Money'), order('Espèces')]
    expect(mostUsedPaymentMethod(orders, ['Espèces', 'Mobile Money'])).toBe('Mobile Money')
  })

  it('ignores a method that was used often in the past but has since been removed from Settings', () => {
    const orders = [order('Chèque'), order('Chèque'), order('Chèque'), order('Espèces')]
    expect(mostUsedPaymentMethod(orders, ['Espèces', 'Mobile Money'])).toBe('Espèces')
  })

  it('returns null when there is no usable history', () => {
    expect(mostUsedPaymentMethod([], ['Espèces'])).toBeNull()
    expect(mostUsedPaymentMethod([order('')], ['Espèces'])).toBeNull()
  })
})
