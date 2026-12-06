import { describe, expect, it } from 'vitest'
import { buildWhatsAppLink, isPlausibleWhatsAppNumber, normalizePhoneForWhatsApp } from './whatsapp'

describe('whatsapp helpers', () => {
  it('strips spaces, dashes, and plus signs, keeping an already-international number untouched', () => {
    expect(normalizePhoneForWhatsApp('+221 77 123 45 67', '221')).toBe('221771234567')
    expect(normalizePhoneForWhatsApp('221771234567', '221')).toBe('221771234567')
  })

  it('prepends the configured default country code to a local-format number missing one', () => {
    expect(normalizePhoneForWhatsApp('771234567', '221')).toBe('221771234567')
    expect(normalizePhoneForWhatsApp('77-123-45-67', '221')).toBe('221771234567')
  })

  it('leaves the number as-is (digits only) when no default country code is configured', () => {
    expect(normalizePhoneForWhatsApp('771234567', '')).toBe('771234567')
  })

  it('flags a short, likely-incomplete number as implausible', () => {
    expect(isPlausibleWhatsAppNumber('1234')).toBe(false)
    expect(isPlausibleWhatsAppNumber('221771234567')).toBe(true)
  })

  it('builds a wa.me link with URL-encoded message text and the normalized number', () => {
    const link = buildWhatsAppLink('771234567', 'Bonjour & merci', '221')
    expect(link).toBe('https://wa.me/221771234567?text=Bonjour%20%26%20merci')
  })

  describe('customer country code resolution (issue 5)', () => {
    it('preserves an explicit "+" prefix even when it differs from the shop default and the customer country code', () => {
      // Customer lives in Senegal (221) in the shop's records, but the number itself is explicitly Ivorian (+225).
      expect(normalizePhoneForWhatsApp('+225 07 12 34 56 78', '221', '221')).toBe('2250712345678')
    })

    it('recognizes a "00" international prefix and does not also prepend a country code', () => {
      expect(normalizePhoneForWhatsApp('00225 07 12 34 56 78', '221', '221')).toBe('2250712345678')
    })

    it("uses the customer's own country code for a local number instead of the shop's default", () => {
      // Shop default is Senegal (221), but this particular customer is Ivorian (225).
      expect(normalizePhoneForWhatsApp('0712345678', '221', '225')).toBe('2250712345678')
    })

    it("falls back to the shop's default country code when the customer has none on file", () => {
      expect(normalizePhoneForWhatsApp('771234567', '221', null)).toBe('221771234567')
      expect(normalizePhoneForWhatsApp('771234567', '221', undefined)).toBe('221771234567')
    })

    it('never double-prefixes a local number that already starts with the resolved country code', () => {
      expect(normalizePhoneForWhatsApp('225 07 12 34 56 78', '221', '225')).toBe('2250712345678')
    })

    it('passes the resolved customer country code through buildWhatsAppLink', () => {
      const link = buildWhatsAppLink('0712345678', 'Bonjour', '221', '225')
      expect(link).toBe('https://wa.me/2250712345678?text=Bonjour')
    })
  })
})
