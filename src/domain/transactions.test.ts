import { describe, expect, it } from 'vitest'
import { isActiveTransaction, netCollected, totalPaid, totalRefunded, validateTransaction, validateVoid } from './transactions'
import type { Transaction } from './types'

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return { id: 't', type: 'payment', amount: 1000, date: 0, method: '', reference: '', reason: '', voidedAt: null, voidReason: '', ...overrides }
}

describe('validateTransaction', () => {
  it('rejects a zero or negative amount', () => {
    expect(validateTransaction([], { type: 'payment', amount: 0 }, 0)).toEqual({ valid: false, error: expect.any(String) })
    expect(validateTransaction([], { type: 'payment', amount: -500 }, 0)).toEqual({ valid: false, error: expect.any(String) })
  })

  it('rejects a non-finite amount (NaN, Infinity)', () => {
    expect(validateTransaction([], { type: 'payment', amount: NaN }, 0).valid).toBe(false)
    expect(validateTransaction([], { type: 'payment', amount: Infinity }, 0).valid).toBe(false)
  })

  it('accepts a positive payment with no prior history', () => {
    expect(validateTransaction([], { type: 'advance', amount: 5000 }, 5000)).toEqual({ valid: true })
  })

  it('rejects a refund larger than everything collected so far', () => {
    const history = [tx({ type: 'advance', amount: 5000 })]
    const result = validateTransaction(history, { type: 'full_refund', amount: 50000 }, 0)
    expect(result.valid).toBe(false)
  })

  it('accepts a refund that exactly matches what was collected', () => {
    const history = [tx({ type: 'advance', amount: 5000 })]
    expect(validateTransaction(history, { type: 'full_refund', amount: 5000 }, 0)).toEqual({ valid: true })
  })

  it('accepts a partial refund smaller than what was collected', () => {
    const history = [tx({ type: 'advance', amount: 5000 })]
    expect(validateTransaction(history, { type: 'partial_refund', amount: 2000 }, 0)).toEqual({ valid: true })
  })

  it('rejects a refund when nothing has ever been collected', () => {
    expect(validateTransaction([], { type: 'partial_refund', amount: 100 }, 0).valid).toBe(false)
  })

  it('accounts for prior refunds already reducing the collectible balance before allowing another one', () => {
    const history = [tx({ type: 'advance', amount: 5000 }), tx({ id: 't2', type: 'partial_refund', amount: 3000 })]
    // only 2000 left net — a further refund of 2500 must be rejected
    expect(netCollected(history)).toBe(2000)
    expect(validateTransaction(history, { type: 'partial_refund', amount: 2500 }, 0).valid).toBe(false)
    expect(validateTransaction(history, { type: 'partial_refund', amount: 2000 }, 0).valid).toBe(true)
  })

  it('does not apply the refund ceiling to non-refund operations', () => {
    const history = [tx({ type: 'advance', amount: 100 })]
    // a new payment/advance is not capped by what's already collected
    expect(validateTransaction(history, { type: 'payment', amount: 1000000 }, 1000000)).toEqual({ valid: true })
  })

  describe('full_refund must equal exactly the remaining refundable amount (confirmed real gap fixed)', () => {
    it('rejects a full_refund smaller than what was actually collected — a "full" refund must not leave money unaccounted', () => {
      const history = [tx({ type: 'advance', amount: 5000 })]
      const result = validateTransaction(history, { type: 'full_refund', amount: 2000 }, 0)
      expect(result.valid).toBe(false)
    })

    it('rejects a full_refund larger than what was collected (already covered by the general refund ceiling, verified here for this type specifically)', () => {
      const history = [tx({ type: 'advance', amount: 5000 })]
      expect(validateTransaction(history, { type: 'full_refund', amount: 5001 }, 0).valid).toBe(false)
    })

    it('rejects any full_refund when nothing has been collected — there is nothing to equal', () => {
      expect(validateTransaction([], { type: 'full_refund', amount: 100 }, 0).valid).toBe(false)
    })
  })

  describe('full_payment must cover at least the outstanding balance (confirmed real gap fixed)', () => {
    it('rejects a full_payment smaller than the outstanding balance — "full" must not mean "partial"', () => {
      const result = validateTransaction([], { type: 'full_payment', amount: 3000 }, 5000)
      expect(result.valid).toBe(false)
    })

    it('accepts a full_payment that exactly matches the outstanding balance', () => {
      expect(validateTransaction([], { type: 'full_payment', amount: 5000 }, 5000).valid).toBe(true)
    })

    it('accepts a full_payment larger than the outstanding balance (an overpayment, already a supported concept elsewhere)', () => {
      expect(validateTransaction([], { type: 'full_payment', amount: 6000 }, 5000).valid).toBe(true)
    })

    it('does not apply the full_payment floor to a regular advance/payment', () => {
      expect(validateTransaction([], { type: 'payment', amount: 100 }, 5000).valid).toBe(true)
    })
  })
})

describe('append-only financial history: voiding never deletes a transaction', () => {
  it('a voided transaction is excluded from netCollected/totalPaid, but the record itself is untouched by the caller', () => {
    const active = tx({ id: 't1', type: 'payment', amount: 5000 })
    const voided = tx({ id: 't2', type: 'payment', amount: 2000, voidedAt: 123456, voidReason: 'Erreur de saisie' })
    const history = [active, voided]

    expect(netCollected(history)).toBe(5000) // the voided 2000 never counts
    expect(totalPaid(history)).toBe(5000)
    // The voided record itself is completely intact — nothing erases its original amount/date/method.
    expect(voided.amount).toBe(2000)
    expect(voided.id).toBe('t2')
  })

  it('a voided refund is also excluded from totalRefunded', () => {
    const history = [
      tx({ id: 't1', type: 'payment', amount: 10000 }),
      tx({ id: 't2', type: 'partial_refund', amount: 3000, voidedAt: 999, voidReason: 'Annulé par erreur' }),
    ]
    expect(totalRefunded(history)).toBe(0)
    expect(netCollected(history)).toBe(10000) // the voided refund no longer reduces it
  })

  describe('validateVoid', () => {
    it('allows voiding a payment that nothing else depends on', () => {
      const history = [tx({ id: 't1', type: 'payment', amount: 5000 })]
      expect(validateVoid(history, 't1')).toEqual({ valid: true })
    })

    it('rejects voiding a transaction that does not exist', () => {
      expect(validateVoid([], 'does-not-exist').valid).toBe(false)
    })

    it('rejects voiding a transaction that was already voided (no double-void)', () => {
      const history = [tx({ id: 't1', type: 'payment', amount: 5000, voidedAt: 123, voidReason: 'first void' })]
      expect(validateVoid(history, 't1').valid).toBe(false)
    })

    it('rejects voiding a payment that a later refund already depends on, to prevent an impossible negative balance', () => {
      const history = [
        tx({ id: 't1', type: 'payment', amount: 5000 }),
        tx({ id: 't2', type: 'partial_refund', amount: 3000 }), // only possible because t1 collected 5000
      ]
      // Voiding t1 would leave the refund with nothing to have been refunded from (net would be -3000).
      expect(validateVoid(history, 't1').valid).toBe(false)
      // But voiding the refund itself (t2) is fine — it only increases the net collected.
      expect(validateVoid(history, 't2').valid).toBe(true)
    })
  })

  describe('voidedAt = 0 edge case (0 is a valid timestamp, but falsy in JavaScript)', () => {
    it('treats a transaction voided at timestamp 0 as voided, not active', () => {
      expect(isActiveTransaction(tx({ id: 't1', voidedAt: 0, voidReason: 'erreur' }))).toBe(false)
      expect(isActiveTransaction(tx({ id: 't2', voidedAt: null }))).toBe(true)
    })

    it('excludes a voidedAt = 0 transaction from netCollected/totalPaid/totalRefunded', () => {
      const history = [
        tx({ id: 't1', type: 'payment', amount: 10000 }),
        tx({ id: 't2', type: 'payment', amount: 2000, voidedAt: 0, voidReason: 'Erreur de saisie' }),
        tx({ id: 't3', type: 'partial_refund', amount: 1000, voidedAt: 0, voidReason: 'Annulé par erreur' }),
      ]
      expect(netCollected(history)).toBe(10000)
      expect(totalPaid(history)).toBe(10000)
      expect(totalRefunded(history)).toBe(0)
    })

    it('rejects voiding a transaction whose voidedAt is 0 — it is already voided, no double-void', () => {
      const history = [tx({ id: 't1', type: 'payment', amount: 5000, voidedAt: 0, voidReason: 'first void' })]
      expect(validateVoid(history, 't1')).toEqual({ valid: false, error: 'Cette opération a déjà été annulée.' })
    })
  })
})
