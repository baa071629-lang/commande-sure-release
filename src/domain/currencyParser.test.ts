import { describe, expect, it } from 'vitest'
import { parseCurrencyInput, validateAmountInput } from './currencyParser'

describe('parseCurrencyInput — XOF (0 decimals)', () => {
  it('parses a plain integer', () => {
    expect(parseCurrencyInput('20000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses with a regular space as thousands separator', () => {
    expect(parseCurrencyInput('20 000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses with a non-breaking space (U+00A0)', () => {
    expect(parseCurrencyInput('20 000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses with a narrow no-break space (U+202F)', () => {
    expect(parseCurrencyInput('20 000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses a dot as a thousands separator', () => {
    expect(parseCurrencyInput('20.000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses a comma as a thousands separator', () => {
    expect(parseCurrencyInput('20,000', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
  it('parses multiple grouping separators', () => {
    expect(parseCurrencyInput('1.234.567', 'XOF')).toEqual({ valid: true, minorUnits: 1234567 })
    expect(parseCurrencyInput('1 234 567', 'XOF')).toEqual({ valid: true, minorUnits: 1234567 })
  })
  it('rejects a decimal amount — XOF has no subdivision', () => {
    expect(parseCurrencyInput('20.5', 'XOF').valid).toBe(false)
    expect(parseCurrencyInput('20,99', 'XOF').valid).toBe(false)
  })
  it('rejects inconsistent grouping (not groups of 3)', () => {
    expect(parseCurrencyInput('20.00', 'XOF').valid).toBe(false) // 2 digits after separator: neither a valid XOF decimal nor a 3-digit group
    expect(parseCurrencyInput('1.23.456', 'XOF').valid).toBe(false) // middle group only 2 digits
  })
  it('rejects empty input, with an explanatory error rather than silently returning zero', () => {
    const result = parseCurrencyInput('', 'XOF')
    expect(result.valid).toBe(false)
    expect(result.error).toBeTruthy()
  })
  it('rejects garbage text', () => {
    expect(parseCurrencyInput('abc', 'XOF').valid).toBe(false)
    expect(parseCurrencyInput('20k', 'XOF').valid).toBe(false)
  })
})

describe('parseCurrencyInput — XAF (0 decimals, same rules as XOF)', () => {
  it('handles every documented format', () => {
    expect(parseCurrencyInput('20000', 'XAF')).toEqual({ valid: true, minorUnits: 20000 })
    expect(parseCurrencyInput('20 000', 'XAF')).toEqual({ valid: true, minorUnits: 20000 })
    expect(parseCurrencyInput('20.000', 'XAF')).toEqual({ valid: true, minorUnits: 20000 })
    expect(parseCurrencyInput('20,000', 'XAF')).toEqual({ valid: true, minorUnits: 20000 })
  })
})

describe('parseCurrencyInput — GNF (0 decimals)', () => {
  it('handles thousands separators like the other zero-decimal currencies', () => {
    expect(parseCurrencyInput('150 000', 'GNF')).toEqual({ valid: true, minorUnits: 150000 })
    expect(parseCurrencyInput('150.000', 'GNF')).toEqual({ valid: true, minorUnits: 150000 })
  })
})

describe('parseCurrencyInput — EUR (2 decimals)', () => {
  it('parses a plain integer as whole euros', () => {
    expect(parseCurrencyInput('20', 'EUR')).toEqual({ valid: true, minorUnits: 2000 })
  })
  it('parses a decimal amount with a dot', () => {
    expect(parseCurrencyInput('19.99', 'EUR')).toEqual({ valid: true, minorUnits: 1999 })
  })
  it('parses a decimal amount with a comma', () => {
    expect(parseCurrencyInput('19,99', 'EUR')).toEqual({ valid: true, minorUnits: 1999 })
  })
  it('parses a single decimal digit by padding it', () => {
    expect(parseCurrencyInput('19.5', 'EUR')).toEqual({ valid: true, minorUnits: 1950 })
  })
  it('parses thousands grouping with a decimal part (US style)', () => {
    expect(parseCurrencyInput('1,234.56', 'EUR')).toEqual({ valid: true, minorUnits: 123456 })
  })
  it('parses thousands grouping with a decimal part (EU style)', () => {
    expect(parseCurrencyInput('1.234,56', 'EUR')).toEqual({ valid: true, minorUnits: 123456 })
  })
  it('parses a thousands-only amount with no decimal part', () => {
    expect(parseCurrencyInput('20.000', 'EUR')).toEqual({ valid: true, minorUnits: 2000000 })
    expect(parseCurrencyInput('20 000', 'EUR')).toEqual({ valid: true, minorUnits: 2000000 })
  })
  it('rejects more decimal digits than the currency supports', () => {
    expect(parseCurrencyInput('20.1234', 'EUR').valid).toBe(false)
  })
  it('rejects inconsistent separators (two decimal-looking markers)', () => {
    expect(parseCurrencyInput('20.50.30', 'EUR').valid).toBe(false)
  })
})

describe('parseCurrencyInput — USD (2 decimals, same rules as EUR)', () => {
  it('handles decimals and thousands grouping', () => {
    expect(parseCurrencyInput('1,234.56', 'USD')).toEqual({ valid: true, minorUnits: 123456 })
    expect(parseCurrencyInput('99.99', 'USD')).toEqual({ valid: true, minorUnits: 9999 })
  })
})

describe('parseCurrencyInput — negative and invalid values', () => {
  it('parseCurrencyInput itself still accepts negative syntax (it is a general-purpose number parser) — sign policy is enforced by validateAmountInput, the actual form boundary', () => {
    expect(parseCurrencyInput('-5000', 'XOF')).toEqual({ valid: true, minorUnits: -5000 })
  })
  it('never silently converts invalid input into zero — it reports valid:false with an error', () => {
    const result = parseCurrencyInput('vingt mille', 'XOF')
    expect(result.valid).toBe(false)
    expect(result.minorUnits).toBe(0)
    expect(result.error).toBeTruthy()
  })
})

describe('validateAmountInput — sign enforcement at the form boundary (confirmed real bug fixed: "-20 000 XOF" used to be accepted)', () => {
  it('rejects a negative amount for a "nonNegative" field (e.g. a delivery fee, a packaging cost)', () => {
    expect(validateAmountInput('-20000', 'XOF')).toBeTruthy() // default constraint is nonNegative
    expect(validateAmountInput('-20 000', 'XOF', 'nonNegative')).toBeTruthy()
  })

  it('accepts zero for a "nonNegative" field', () => {
    expect(validateAmountInput('0', 'XOF', 'nonNegative')).toBeNull()
  })

  it('rejects a negative amount for a "positive" field (e.g. a selling price, an expense)', () => {
    expect(validateAmountInput('-20000', 'XOF', 'positive')).toBeTruthy()
  })

  it('rejects zero for a "positive" field — a selling price of 0 is not a valid sale', () => {
    expect(validateAmountInput('0', 'XOF', 'positive')).toBeTruthy()
  })

  it('accepts a well-formed positive amount under either constraint', () => {
    expect(validateAmountInput('20000', 'XOF', 'nonNegative')).toBeNull()
    expect(validateAmountInput('20000', 'XOF', 'positive')).toBeNull()
  })

  it('an empty "nonNegative" field is not an error — a blank cost/fee legitimately means "none" (0)', () => {
    expect(validateAmountInput('', 'XOF', 'nonNegative')).toBeNull()
    expect(validateAmountInput('   ', 'XOF', 'nonNegative')).toBeNull()
  })

  it('an empty "positive" field IS an error — confirmed real bug fixed (used to silently save as 0, e.g. a blank selling price)', () => {
    expect(validateAmountInput('', 'XOF', 'positive')).toBeTruthy()
    expect(validateAmountInput('   ', 'XOF', 'positive')).toBeTruthy()
  })

  it('a syntactically invalid amount is still rejected before the sign check even runs', () => {
    expect(validateAmountInput('abc', 'XOF', 'positive')).toBeTruthy()
  })
})

describe('pasted values (e.g. copied from a spreadsheet total)', () => {
  it('parses a pasted value with trailing/leading whitespace', () => {
    expect(parseCurrencyInput('  20 000  ', 'XOF')).toEqual({ valid: true, minorUnits: 20000 })
  })
})
