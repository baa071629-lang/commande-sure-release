/**
 * All money in this app is an integer number of "minor units" of the configured
 * currency (e.g. centimes for EUR/MAD, whole francs for XOF/XAF which have no
 * practical subdivision). Arithmetic never touches floating point, so rounding
 * errors are impossible. Only `format` and `parseAmount` cross the boundary
 * to/from human-readable decimal text, and both avoid float math.
 */

import { parseCurrencyInput } from './currencyParser'

export type MinorUnits = number

const fractionDigitsCache = new Map<string, number>()

export function fractionDigitsFor(currencyCode: string): number {
  const cached = fractionDigitsCache.get(currencyCode)
  if (cached !== undefined) return cached
  const digits = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currencyCode,
  }).resolvedOptions().maximumFractionDigits ?? 2
  fractionDigitsCache.set(currencyCode, digits)
  return digits
}

/**
 * Intl's own currency symbol for XOF/XAF ("F CFA" or just the ISO code depending on
 * the JS engine's CLDR data) doesn't match what sellers actually call it locally.
 * This overrides the display label while leaving parsing/arithmetic untouched.
 */
const CURRENCY_DISPLAY_OVERRIDE: Record<string, string> = {
  XOF: 'FCFA',
  XAF: 'FCFA',
}

/** Short display label for a currency code, e.g. for field hints like "Coût (FCFA)". */
export function currencyDisplayLabel(currencyCode: string): string {
  return CURRENCY_DISPLAY_OVERRIDE[currencyCode] ?? currencyCode
}

/** Formats an integer minor-units amount as localized currency text, e.g. 150000 -> "1 500,00 €". */
export function formatMoney(amount: MinorUnits, currencyCode: string): string {
  const digits = fractionDigitsFor(currencyCode)
  const divisor = 10 ** digits
  const override = CURRENCY_DISPLAY_OVERRIDE[currencyCode]
  if (override) {
    const number = new Intl.NumberFormat('fr-FR', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount / divisor)
    return `${number} ${override}`
  }
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / divisor)
}

/**
 * Parses user-entered amount text into integer minor units for the given currency, handling
 * thousands separators (spaces of any kind, repeated `.`/`,`) and decimal separators correctly —
 * see `currencyParser.ts` for the full rules. Returns 0 for empty or unparseable input: this
 * function is meant for live previews (e.g. a running total while typing) where a transient 0 is
 * acceptable. Code paths that must not silently accept invalid input (e.g. submitting a form)
 * should call `parseCurrencyInput` directly and surface `error` to the user instead.
 */
export function parseAmount(input: string, currencyCode: string): MinorUnits {
  const result = parseCurrencyInput(input, currencyCode)
  return result.valid ? result.minorUnits : 0
}

/** Plain decimal string (e.g. "1234.56") for pre-filling an editable amount field, no grouping/currency symbol. */
export function toInputString(amount: MinorUnits, currencyCode: string): string {
  const digits = fractionDigitsFor(currencyCode)
  if (digits === 0) return String(amount)
  const divisor = 10 ** digits
  const sign = amount < 0 ? '-' : ''
  const absAmount = Math.abs(amount)
  const whole = Math.floor(absAmount / divisor)
  const fraction = String(absAmount % divisor).padStart(digits, '0')
  return `${sign}${whole}.${fraction}`
}

export function sumMoney(amounts: MinorUnits[]): MinorUnits {
  return amounts.reduce((total, amount) => total + amount, 0)
}

/**
 * Orders keep the currency they were created in. Aggregating amounts across
 * different currencies would be meaningless (no exchange rate is available
 * offline), so dashboards/statistics must only sum orders matching the
 * currently configured currency and say so when some are excluded — never
 * silently add XOF and EUR integers together.
 */
export function splitByCurrency<T extends { currencyCode: string }>(
  items: T[],
  currentCurrencyCode: string,
): { matching: T[]; otherCurrencyCount: number } {
  const matching = items.filter((item) => item.currencyCode === currentCurrencyCode)
  return { matching, otherCurrencyCount: items.length - matching.length }
}
