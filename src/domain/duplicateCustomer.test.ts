import { describe, expect, it } from 'vitest'
import { findPotentialDuplicate, normalizePhoneDigits } from './duplicateCustomer'
import type { Customer } from './types'

function customer(overrides: Partial<Customer>): Customer {
  return {
    id: 'c1',
    name: 'Client',
    phone: '',
    secondPhone: '',
    countryCode: null,
    city: '',
    neighborhood: '',
    address: '',
    landmark: '',
    notes: '',
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

describe('normalizePhoneDigits', () => {
  it('strips spaces, dashes, and plus signs', () => {
    expect(normalizePhoneDigits('77 123-45 67')).toBe('771234567')
    expect(normalizePhoneDigits('+221771234567')).toBe('221771234567')
  })
})

describe('findPotentialDuplicate', () => {
  it('finds a match even when the phone was typed with different spacing/punctuation', () => {
    const existing = [customer({ id: 'c1', name: 'Awa', phone: '77 123 45 67' })]
    const match = findPotentialDuplicate(existing, '771234567')
    expect(match?.id).toBe('c1')
  })

  it('also matches against the second phone number', () => {
    const existing = [customer({ id: 'c1', name: 'Awa', phone: '700000000', secondPhone: '771234567' })]
    expect(findPotentialDuplicate(existing, '77 12 34 67')).toBeNull() // different number entirely
    expect(findPotentialDuplicate(existing, '771234567')?.id).toBe('c1')
  })

  it('excludes the customer being edited, so editing your own phone never flags itself', () => {
    const existing = [customer({ id: 'c1', phone: '771234567' })]
    expect(findPotentialDuplicate(existing, '771234567', 'c1')).toBeNull()
  })

  it('returns null for a too-short number to avoid false positives', () => {
    const existing = [customer({ id: 'c1', phone: '123' })]
    expect(findPotentialDuplicate(existing, '123')).toBeNull()
  })

  it('returns null when nothing matches', () => {
    const existing = [customer({ id: 'c1', phone: '771234567' })]
    expect(findPotentialDuplicate(existing, '709999999')).toBeNull()
  })
})
