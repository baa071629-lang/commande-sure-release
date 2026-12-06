import { COUNTRIES } from './countries'

/**
 * Derived from the 24 supported countries so this list can never drift out of sync with
 * them. The country is always the primary way to set up the currency (Section 3); this
 * list only exists for the rare manual override in Settings.
 */
export const CURRENCIES: { code: string; label: string }[] = Array.from(
  new Map(
    COUNTRIES.map((country) => [
      country.currencyCode,
      {
        code: country.currencyCode,
        label: `${country.currencyCode === 'XOF' || country.currencyCode === 'XAF' ? 'FCFA' : country.currencyCode} — ${currencyName(country.currencyCode)}`,
      },
    ]),
  ).values(),
)

function currencyName(code: string): string {
  const names: Record<string, string> = {
    XOF: 'Franc CFA (UEMOA)',
    XAF: 'Franc CFA (CEMAC)',
    GNF: 'Franc guinéen',
    MRU: 'Ouguiya mauritanien',
    CDF: 'Franc congolais',
    RWF: 'Franc rwandais',
    BIF: 'Franc burundais',
    MGA: 'Ariary malgache',
    KMF: 'Franc comorien',
    DJF: 'Franc djiboutien',
    MAD: 'Dirham marocain',
    DZD: 'Dinar algérien',
    TND: 'Dinar tunisien',
  }
  return names[code] ?? code
}
