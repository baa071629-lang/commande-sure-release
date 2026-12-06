import { fractionDigitsFor } from './money'

/**
 * Dedicated currency input parser (Priority 3 of the audit brief). Handles thousands separators
 * and decimal separators correctly per-currency, instead of the old single `replace(',', '.')`
 * which silently mis-parsed "20 000" as 20 and "20.000" as 20 for a zero-decimal currency like XOF.
 *
 * Design: regular/non-breaking/narrow-non-breaking/thin spaces are ALWAYS thousands grouping,
 * never a decimal marker. For `.`/`,`: if both appear, the rightmost one is the decimal
 * separator and the other must be valid 3-digit grouping. If only one appears more than once,
 * it must be 3-digit grouping (you can't have two decimal points). If it appears exactly once,
 * it's classified as decimal or thousands based on how many digits follow it and how many
 * decimal digits the currency actually has — ambiguous or inconsistent input is rejected
 * rather than guessed, per the brief's "never silently convert to zero" rule.
 */

export interface CurrencyParseResult {
  valid: boolean
  /** Integer minor units. 0 when `valid` is false — callers must check `valid`, not just this value. */
  minorUnits: number
  error?: string
}

const SPACE_CHARS = /[\s    ]/g

function invalid(error: string): CurrencyParseResult {
  return { valid: false, minorUnits: 0, error }
}

/** Groups split by a repeated (or single, grouping-classified) separator: first group 1-3 digits, every other group exactly 3. */
function isValidGrouping(groups: string[]): boolean {
  if (groups.length < 2) return false
  if (groups[0].length < 1 || groups[0].length > 3) return false
  return groups.slice(1).every((group) => group.length === 3)
}

type SeparatorRole = 'decimal' | 'thousands' | 'invalid'

function classifySingleSeparator(rightLength: number, fractionDigits: number): SeparatorRole {
  if (fractionDigits !== 0 && rightLength === fractionDigits) return 'decimal' // exact fit for this currency's own precision
  if (rightLength === 3) return 'thousands' // classic grouping — can't be a valid fraction length when it doesn't match above
  if (fractionDigits > 0 && rightLength >= 1 && rightLength < fractionDigits) return 'decimal' // e.g. "20.5" for a 2-decimal currency
  return 'invalid'
}

/**
 * Which sign a field's value is allowed to have, AND whether leaving it blank is itself acceptable.
 * There is no legitimate amount field anywhere in this app that should accept a genuinely negative
 * value — a refund is a positive amount distinguished by its transaction `type`, never by a
 * negative sign; a correction to a mistaken entry is made by voiding the transaction
 * (`voidTransaction`), never by entering a negative number.
 * - `nonNegative`: 0 is a legitimate value AND a blank field defaults to 0 — for a field that's
 *   genuinely optional (e.g. an order's extra delivery cost, left blank when there isn't one).
 * - `nonNegativeRequired`: 0 is a legitimate, explicitly-entered value, but the field itself cannot
 *   be left blank — for a cost that materially affects a profit calculation (`purchaseCost`,
 *   `unitCost`): confirmed real gap fixed, `parseAmount('', ...)` silently returns 0 for an
 *   unparseable/empty input, which let a seller who simply forgot to fill in a cost field produce a
 *   misleadingly inflated profit with no warning at all. "Free sample, cost 0" must still be
 *   explicitly typed, not just left empty.
 * - `positive`: 0 doesn't make sense either (a selling price, an expense amount) — blank is rejected
 *   the same way as `nonNegativeRequired`, just with a stricter sign check once filled in.
 */
export type AmountConstraint = 'positive' | 'nonNegative' | 'nonNegativeRequired'

/**
 * For form submission: an empty `nonNegative` field is treated as "0" (not an error — a cost/fee
 * left blank legitimately means "none"), but an empty `positive` or `nonNegativeRequired` field is
 * REJECTED — see `AmountConstraint`'s doc comment for why each case needs this. Non-empty
 * unparseable OR wrongly-signed input must also block submission with a visible explanation, never
 * silently save as entered. Returns null when the input is fine to submit. `parseCurrencyInput`
 * itself still accepts a leading "-" (it's a general-purpose parser), but this is the boundary every
 * form actually calls before saving — this is where a negative price/cost/fee/payment is rejected,
 * not deep inside the parser.
 */
export function validateAmountInput(input: string, currencyCode: string, constraint: AmountConstraint = 'nonNegative'): string | null {
  if (input.trim() === '') {
    return constraint === 'nonNegative' ? null : 'Ce montant est obligatoire.'
  }
  const result = parseCurrencyInput(input, currencyCode)
  if (!result.valid) return result.error ?? 'Montant invalide.'
  if (constraint === 'positive' && result.minorUnits <= 0) {
    return 'Le montant doit être strictement supérieur à zéro.'
  }
  if ((constraint === 'nonNegative' || constraint === 'nonNegativeRequired') && result.minorUnits < 0) {
    return 'Le montant ne peut pas être négatif.'
  }
  return null
}

export function parseCurrencyInput(rawInput: string, currencyCode: string): CurrencyParseResult {
  const fractionDigits = fractionDigitsFor(currencyCode)
  let text = rawInput.trim()
  if (text === '') return invalid('Montant vide.')

  text = text.replace(SPACE_CHARS, '')

  let isNegative = false
  if (text.startsWith('-')) {
    isNegative = true
    text = text.slice(1)
  } else if (text.startsWith('+')) {
    text = text.slice(1)
  }

  if (text === '' || !/^[0-9.,]+$/.test(text)) {
    return invalid('Montant invalide : utilisez uniquement des chiffres.')
  }

  const dotCount = (text.match(/\./g) ?? []).length
  const commaCount = (text.match(/,/g) ?? []).length

  let wholePart: string
  let fractionalPart = ''

  if (dotCount > 0 && commaCount > 0) {
    const lastDot = text.lastIndexOf('.')
    const lastComma = text.lastIndexOf(',')
    const decimalIndex = Math.max(lastDot, lastComma)
    const decimalChar = text[decimalIndex]
    const groupChar = decimalChar === '.' ? ',' : '.'
    const beforeDecimal = text.slice(0, decimalIndex)
    if (beforeDecimal.includes(decimalChar)) {
      return invalid('Montant invalide : séparateurs incohérents.')
    }
    const groups = beforeDecimal.split(groupChar)
    if (!isValidGrouping(groups)) {
      return invalid('Montant invalide : séparateurs de milliers incohérents.')
    }
    wholePart = groups.join('')
    fractionalPart = text.slice(decimalIndex + 1)
  } else if (dotCount > 0 || commaCount > 0) {
    const sepChar = dotCount > 0 ? '.' : ','
    const occurrences = dotCount > 0 ? dotCount : commaCount
    if (occurrences > 1) {
      const groups = text.split(sepChar)
      if (!isValidGrouping(groups)) {
        return invalid('Montant invalide : séparateurs de milliers incohérents.')
      }
      wholePart = groups.join('')
    } else {
      const [left, right] = text.split(sepChar)
      const role = classifySingleSeparator(right.length, fractionDigits)
      if (role === 'invalid') {
        return invalid(
          fractionDigits === 0
            ? `${currencyCode} n'a pas de décimales : vérifiez ce montant.`
            : `Montant invalide : nombre de décimales incompatible avec ${currencyCode}.`,
        )
      }
      if (role === 'thousands') {
        if (left.length < 1 || left.length > 3) return invalid('Montant invalide : séparateurs de milliers incohérents.')
        wholePart = left + right
      } else {
        wholePart = left || '0'
        fractionalPart = right
      }
    }
  } else {
    wholePart = text
  }

  if (!/^\d+$/.test(wholePart)) return invalid('Montant invalide.')
  if (fractionalPart !== '' && !/^\d+$/.test(fractionalPart)) return invalid('Montant invalide.')
  if (fractionalPart.length > fractionDigits) {
    return invalid(`Trop de décimales pour ${currencyCode} (maximum ${fractionDigits}).`)
  }

  const paddedFraction = fractionalPart.padEnd(fractionDigits, '0')
  const combined = `${wholePart}${paddedFraction}` || '0'
  const value = Number(combined)
  if (!Number.isSafeInteger(value)) return invalid('Montant trop grand.')

  return { valid: true, minorUnits: isNegative ? -value : value }
}
