import { describe, expect, it } from 'vitest'
import { derivePaymentStatus } from './paymentStatus'
import type { Transaction } from './types'

const items = [{ productId: null, name: 'P', unitSellingPrice: 1000, unitCost: 400, quantity: 2 }] // total 2000

function tx(amount: number, type: Transaction['type'] = 'payment'): Transaction {
  return { id: 't', type, amount, date: 0, method: 'cash', reference: '', reason: '', voidedAt: null, voidReason: '' }
}

describe('derivePaymentStatus', () => {
  it('is unpaid when no transactions exist', () => {
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions: [] })).toBe('unpaid')
  })

  it('is partial when less than the total was collected', () => {
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions: [tx(1000)] })).toBe('partial')
  })

  it('is paid when the full total was collected', () => {
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions: [tx(2000)] })).toBe('paid')
  })

  it('is paid when more than the total was collected (overpayment)', () => {
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions: [tx(2500)] })).toBe('paid')
  })

  it('includes the delivery fee charged to the customer in the total owed', () => {
    // total owed = 2000 (items) + 500 (delivery) = 2500
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 500, transactions: [tx(2000)] })).toBe('partial')
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 500, transactions: [tx(2500)] })).toBe('paid')
  })

  it('a full refund after full payment brings the status back to unpaid', () => {
    const transactions = [tx(2000, 'full_payment'), tx(2000, 'full_refund')]
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions })).toBe('unpaid')
  })

  it('a partial refund after full payment brings the status back to partial', () => {
    const transactions = [tx(2000, 'full_payment'), tx(500, 'partial_refund')]
    expect(derivePaymentStatus({ items, deliveryFeeCharged: 0, transactions })).toBe('partial')
  })
})
