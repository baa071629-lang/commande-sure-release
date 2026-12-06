import type { Customer } from './types'

/** Strips everything but digits, so "77 123 45 67" and "771234567" compare equal. */
export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '')
}

/**
 * Finds an existing customer whose phone (or second phone) matches the given phone number,
 * so the seller can be warned before creating an unintentional duplicate — this never blocks
 * creation, it only informs.
 */
export function findPotentialDuplicate(customers: Customer[], phone: string, excludeId?: string): Customer | null {
  const target = normalizePhoneDigits(phone)
  if (target.length < 6) return null // too short to be a meaningful match, avoid false positives
  return (
    customers.find(
      (customer) =>
        customer.id !== excludeId &&
        (normalizePhoneDigits(customer.phone) === target || (customer.secondPhone && normalizePhoneDigits(customer.secondPhone) === target)),
    ) ?? null
  )
}
