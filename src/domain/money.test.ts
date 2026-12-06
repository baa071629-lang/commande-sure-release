import { describe, expect, it } from 'vitest'
import { formatMoney, parseAmount, splitByCurrency, sumMoney } from './money'

function normalizeSpaces(text: string): string {
  return text.replace(/[  ]/g, ' ')
}

describe('money (integer minor units, no floating point)', () => {
  it('parses decimal text into integer minor units for a 2-decimal currency', () => {
    expect(parseAmount('1500.50', 'EUR')).toBe(150050)
    expect(parseAmount('1500,5', 'EUR')).toBe(150050)
    expect(parseAmount('10', 'EUR')).toBe(1000)
    expect(parseAmount('0.01', 'EUR')).toBe(1)
  })

  it('parses amounts for a 0-decimal currency (XOF) as whole units', () => {
    expect(parseAmount('1500', 'XOF')).toBe(1500)
  })

  it('treats a decimal amount for a 0-decimal currency as invalid rather than silently truncating it (see currencyParser.test.ts)', () => {
    // XOF has no subdivision — "1500.99" is ambiguous/wrong input, not "1500 and some cents to discard".
    // parseAmount() falls back to 0 for genuinely invalid input; callers that must not silently accept
    // invalid input (e.g. submitting a form) should use parseCurrencyInput directly instead.
    expect(parseAmount('1500.99', 'XOF')).toBe(0)
  })

  it('handles negative amounts', () => {
    expect(parseAmount('-250', 'XOF')).toBe(-250)
  })

  it('returns 0 for empty or invalid input', () => {
    expect(parseAmount('', 'XOF')).toBe(0)
    expect(parseAmount('abc', 'XOF')).toBe(0)
  })

  it('formats integer minor units back into currency text', () => {
    expect(normalizeSpaces(formatMoney(150050, 'EUR'))).toContain('1 500,50')
    expect(normalizeSpaces(formatMoney(1500, 'XOF'))).toContain('1 500')
  })

  it('displays XOF and XAF as "FCFA" (the name sellers actually use), not the raw ISO code', () => {
    expect(normalizeSpaces(formatMoney(1500, 'XOF'))).toBe('1 500 FCFA')
    expect(normalizeSpaces(formatMoney(1500, 'XAF'))).toBe('1 500 FCFA')
  })

  it('never produces floating point drift across many additions', () => {
    const amounts = Array.from({ length: 10000 }, () => parseAmount('0.01', 'EUR'))
    expect(sumMoney(amounts)).toBe(10000) // 10000 * 1 cent = 10000 cents (100.00 EUR)
  })

  it('round-trips parse -> format without precision loss', () => {
    const minorUnits = parseAmount('1234.56', 'EUR')
    expect(normalizeSpaces(formatMoney(minorUnits, 'EUR'))).toContain('1 234,56')
  })

  describe('splitByCurrency (changing the global currency must never corrupt old orders)', () => {
    it('only includes items matching the currently configured currency in aggregates', () => {
      const items = [
        { currencyCode: 'XOF', amount: 1000 },
        { currencyCode: 'XOF', amount: 2000 },
        { currencyCode: 'EUR', amount: 50 }, // created before/after a currency change — must not be mixed in
      ]
      const { matching, otherCurrencyCount } = splitByCurrency(items, 'XOF')
      expect(matching).toHaveLength(2)
      expect(matching.every((item) => item.currencyCode === 'XOF')).toBe(true)
      expect(otherCurrencyCount).toBe(1)
    })

    it('reports zero excluded items when everything matches', () => {
      const items = [{ currencyCode: 'XOF', amount: 100 }]
      const { matching, otherCurrencyCount } = splitByCurrency(items, 'XOF')
      expect(matching).toHaveLength(1)
      expect(otherCurrencyCount).toBe(0)
    })
  })
})
