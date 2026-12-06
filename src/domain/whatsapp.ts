import { formatMoney } from './money'
import { orderTotal } from './profitability'
import type { Order } from './types'

/**
 * wa.me requires a bare international number (digits only, country code included, no +, spaces, or dashes).
 * Sellers usually type phone numbers in local format without a country code, so one is prepended
 * when the number doesn't already look like it includes one. Confirmed real bug fixed: this used to
 * ALWAYS prepend the shop's default prefix unless the digits happened to start with that exact
 * prefix — a number already carrying a DIFFERENT explicit international prefix (`+33...`, `0033...`,
 * or simply a customer whose own country differs from the shop's) got a second, wrong prefix
 * stapled onto the front, producing a number that reaches nobody.
 *
 * Resolution order: (1) an explicit `+` prefix is trusted as-is — the number is already complete.
 * (2) a leading `00` is the ITU-recommended alternative way to write an international prefix —
 * same meaning, also trusted as-is. (3) otherwise, the CUSTOMER's own country's phone code is used
 * if known (`customerCountryCode`) — someone's own country is a better guess than the shop's.
 * (4) the shop's own default (`defaultCountryCode`) is only ever the LAST resort, exactly for a
 * customer/snapshot with no known country (including every historical order recorded before
 * `Customer.countryCode` existed — see `migrateLegacyCustomer` in `backup.ts`).
 */
export function normalizePhoneForWhatsApp(phone: string, defaultCountryCode: string, customerCountryCode?: string | null): string {
  const trimmed = phone.trim()
  if (trimmed.startsWith('+')) return trimmed.replace(/\D/g, '')

  const digits = trimmed.replace(/\D/g, '')
  if (digits.startsWith('00')) return digits.slice(2)

  const prefix = customerCountryCode || defaultCountryCode
  if (!prefix) return digits
  if (digits.startsWith(prefix)) return digits
  return `${prefix}${digits}`
}

/** A normalized number shorter than this is almost certainly missing a country code or otherwise wrong. */
const MIN_PLAUSIBLE_LENGTH = 8

export function isPlausibleWhatsAppNumber(normalizedDigits: string): boolean {
  return normalizedDigits.length >= MIN_PLAUSIBLE_LENGTH
}

export function buildConfirmationMessage(order: Order, businessName: string, currencyCode: string): string {
  const lines = [
    `Bonjour ${order.customerSnapshot.name},`,
    businessName ? `Merci pour votre commande chez ${businessName} !` : 'Merci pour votre commande !',
    '',
    ...order.items.map((item) => `• ${item.quantity} × ${item.name}`),
    '',
    `Total : ${formatMoney(orderTotal(order), currencyCode)}`,
    order.customerSnapshot.address || order.customerSnapshot.city
      ? `Livraison à : ${[order.customerSnapshot.address, order.customerSnapshot.neighborhood, order.customerSnapshot.city].filter(Boolean).join(', ')}`
      : '',
    '',
    'Pouvez-vous confirmer cette commande ? Répondez OUI pour valider. Merci !',
  ]
  return lines.filter((line) => line !== undefined).join('\n')
}

export function buildWhatsAppLink(phone: string, message: string, defaultCountryCode: string, customerCountryCode?: string | null): string {
  const normalized = normalizePhoneForWhatsApp(phone, defaultCountryCode, customerCountryCode)
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
}
