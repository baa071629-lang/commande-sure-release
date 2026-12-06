import { describe, expect, it } from 'vitest'
import { COUNTRIES, findCountry } from './countries'

describe('COUNTRIES', () => {
  it('has exactly 24 countries, each with a unique ISO code', () => {
    expect(COUNTRIES).toHaveLength(24)
    const codes = new Set(COUNTRIES.map((c) => c.code))
    expect(codes.size).toBe(24)
  })

  it('never mixes XOF and XAF across countries', () => {
    const xofCountries = COUNTRIES.filter((c) => c.currencyCode === 'XOF')
    const xafCountries = COUNTRIES.filter((c) => c.currencyCode === 'XAF')
    expect(xofCountries.length).toBe(7)
    expect(xafCountries.length).toBe(6)
    expect(new Set([...xofCountries, ...xafCountries].map((c) => c.code)).size).toBe(13)
  })

  it('7.x — Sénégal lists "Mixx by Yas", not the outdated "Free Money" label', () => {
    const senegal = findCountry('SN')!
    expect(senegal.paymentMethods).toContain('Mixx by Yas')
    expect(senegal.paymentMethods).not.toContain('Free Money')
  })

  it('7.x — UEMOA countries do not all share an identical payment-method list (providers differ by country)', () => {
    const senegal = findCountry('SN')!
    const niger = findCountry('NE')!
    const benin = findCountry('BJ')!
    expect(senegal.paymentMethods).not.toEqual(niger.paymentMethods)
    expect(senegal.paymentMethods).not.toEqual(benin.paymentMethods)
    expect(niger.paymentMethods).toContain('Airtel Money') // specific to Niger among UEMOA countries here
  })

  it('every suggested payment method list includes a plain "Autre" and "Espèces" fallback, never implying an exclusive payment API', () => {
    for (const country of COUNTRIES) {
      expect(country.paymentMethods).toContain('Autre')
      expect(country.paymentMethods).toContain('Espèces')
    }
  })
})
