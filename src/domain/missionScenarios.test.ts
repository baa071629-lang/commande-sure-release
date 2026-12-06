import { describe, expect, it } from 'vitest'
import { collected, deliveryLoss, estimatedNetProfit, orderTotal, outstandingAmount, realizedProfit } from './profitability'
import { derivePaymentStatus } from './paymentStatus'
import type { Order, Transaction } from './types'

/**
 * Exact scenarios mandated in the mission brief, with the exact amounts given.
 * Each result below is computed by actually running the engine — none of these
 * numbers are asserted "by hand" without the code producing them.
 */

function tx(partial: Partial<Transaction>): Transaction {
  return { id: 'tx', type: 'payment', amount: 0, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '', ...partial }
}

function baseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o',
    orderNumber: 1,
    customerId: null,
    customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
    items: [],
    source: 'WhatsApp',
    confirmationStatus: 'confirmed',
    deliveryStatus: 'delivered',
    paymentStatus: 'unpaid',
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
    ...overrides,
  }
}

describe('Mission scenario A — commande livrée et payée intégralement', () => {
  // Vente 20000, coût produit 8000, livraison facturée 1500, livraison payée (coût) 1000, autres dépenses 500.
  const order = baseOrder({
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 20000, unitCost: 8000, quantity: 1 }],
    deliveryFeeCharged: 1500,
    deliveryCost: 1000,
    additionalExpenses: 500,
    deliveryStatus: 'delivered',
    transactions: [tx({ type: 'full_payment', amount: 21500 })], // 20000 + 1500 delivery fee, paid in full
  })

  it('total à payer = produits + livraison facturée = 21 500', () => {
    expect(orderTotal(order)).toBe(21500)
  })

  it('reste à payer = 0 (payé intégralement)', () => {
    expect(outstandingAmount(order)).toBe(0)
  })

  it('profit net estimé = 21500 - 8000 - (1000 + 500) = 12 000', () => {
    expect(estimatedNetProfit(order)).toBe(12000)
  })

  it('profit réellement encaissé = profit net estimé, car entièrement payé = 12 000', () => {
    expect(realizedProfit(order)).toBe(12000)
  })

  it('le statut de paiement est "paid"', () => {
    expect(derivePaymentStatus(order)).toBe('paid')
  })
})

describe('Mission scenario B — commande avec avance, encore en attente', () => {
  // Vente 20000, coût produit 8000, avance 5000, commande encore en attente.
  const order = baseOrder({
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 20000, unitCost: 8000, quantity: 1 }],
    deliveryStatus: 'new',
    transactions: [tx({ type: 'advance', amount: 5000 })],
  })

  it('montant encaissé = 5 000 (l\'avance uniquement)', () => {
    expect(collected(order)).toBe(5000)
  })

  it('reste à payer = 20000 - 5000 = 15 000', () => {
    expect(outstandingAmount(order)).toBe(15000)
  })

  it('le profit réellement réalisé n\'est PAS confondu avec un bénéfice : 5000 - 8000 = -3 000 (pas encore rentable)', () => {
    expect(realizedProfit(order)).toBe(-3000)
  })

  it('le statut de paiement est "partial", jamais "paid"', () => {
    expect(derivePaymentStatus(order)).toBe('partial')
  })
})

describe('Mission scenario C — commande refusée, produit récupéré et revendable', () => {
  // Produit récupéré et revendable, frais de livraison payés (1000), aucun paiement conservé.
  const order = baseOrder({
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 15000, unitCost: 6000, quantity: 1 }],
    deliveryStatus: 'refused',
    deliveryCost: 1000,
    returnRecovery: 'resellable',
    transactions: [], // nothing kept
  })

  it('le coût du produit n\'est PAS compté comme perdu, car le produit est revendable', () => {
    // Only the sunk delivery cost (1000) is a real loss — not the 6000 of cost of goods.
    expect(deliveryLoss(order)).toBe(1000)
  })

  it('une commande refusée n\'est jamais traitée comme une vente réussie', () => {
    expect(realizedProfit(order)).toBeLessThan(0)
  })
})

describe('Mission scenario D — commande retournée, produit endommagé, remboursement effectué', () => {
  // Produit endommagé (perte totale du coût), remboursement effectué, frais de livraison non récupérés.
  const order = baseOrder({
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 15000, unitCost: 6000, quantity: 1 }],
    deliveryStatus: 'returned',
    deliveryCost: 1200, // paid to the courier, never recovered
    returnRecovery: 'damaged',
    transactions: [tx({ type: 'advance', amount: 15000 }), tx({ type: 'full_refund', amount: 15000 })],
  })

  it('le montant net encaissé est 0 après le remboursement intégral', () => {
    expect(collected(order)).toBe(0)
  })

  it('la perte inclut le coût du produit endommagé ET les frais de livraison non récupérés : 6000 + 1200 = 7 200', () => {
    expect(deliveryLoss(order)).toBe(7200)
  })
})

describe('Mission scenario E — paiement en plusieurs fois avec remboursement partiel', () => {
  // Plusieurs avances, un paiement complémentaire, un remboursement partiel.
  const order = baseOrder({
    items: [{ productId: null, name: 'Produit', unitSellingPrice: 20000, unitCost: 8000, quantity: 1 }],
    deliveryStatus: 'delivered',
    transactions: [
      tx({ id: 't1', type: 'advance', amount: 5000 }),
      tx({ id: 't2', type: 'advance', amount: 5000 }),
      tx({ id: 't3', type: 'payment', amount: 10000 }), // total paid so far: 20000
      tx({ id: 't4', type: 'partial_refund', amount: 2000 }), // customer returned part of it
    ],
  })

  it('le montant net encaissé tient compte de toutes les opérations : 5000+5000+10000-2000 = 18 000', () => {
    expect(collected(order)).toBe(18000)
  })

  it('le reste à payer reflète le remboursement : 20000 - 18000 = 2 000', () => {
    expect(outstandingAmount(order)).toBe(2000)
  })

  it('le statut de paiement redevient "partial" après le remboursement partiel', () => {
    expect(derivePaymentStatus(order)).toBe('partial')
  })
})
