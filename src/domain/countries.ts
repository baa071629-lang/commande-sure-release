/**
 * Reference table for the initial country/currency setup (Section 3 of the brief).
 * The country is the single source of truth for currency and phone code — a user
 * never picks a currency directly during onboarding, which is what guarantees
 * XOF and XAF (both commonly called "FCFA") can never be mixed up: each country
 * maps to exactly one of the two, never both.
 */
export interface Country {
  code: string // ISO 3166-1 alpha-2
  name: string
  currencyCode: string
  /** Dialing code without the leading "+", used to normalize local phone numbers for WhatsApp. */
  phoneCode: string
  /** Suggested payment methods for this market — a plain record-keeping list, not an API integration. */
  paymentMethods: string[]
}

const MOBILE_MONEY_CEMAC = ['Espèces', 'Orange Money', 'MTN Mobile Money', 'Virement bancaire', 'Autre']

export const COUNTRIES: Country[] = [
  // Zone XOF (UEMOA) — 7 pays. Each country has its own list: mobile money providers differ a lot
  // from one UEMOA country to another (e.g. Wave is a major player in Sénégal/Côte d'Ivoire/Mali
  // but far less present in Niger; MTN doesn't operate mobile money in Sénégal since 2024). These
  // are a starting suggestion the seller can freely edit afterwards — never a payment API
  // integration.
  {
    code: 'SN',
    name: 'Sénégal',
    currencyCode: 'XOF',
    phoneCode: '221',
    // "Free Money" was rebranded "Mixx by Yas" in November 2024 when Free Sénégal became Yas.
    paymentMethods: ['Espèces', 'Wave', 'Orange Money', 'Mixx by Yas', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'CI',
    name: "Côte d'Ivoire",
    currencyCode: 'XOF',
    phoneCode: '225',
    paymentMethods: ['Espèces', 'Orange Money', 'MTN Mobile Money', 'Moov Money', 'Wave', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'ML',
    name: 'Mali',
    currencyCode: 'XOF',
    phoneCode: '223',
    paymentMethods: ['Espèces', 'Orange Money', 'Moov Money', 'Wave', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'BF',
    name: 'Burkina Faso',
    currencyCode: 'XOF',
    phoneCode: '226',
    paymentMethods: ['Espèces', 'Orange Money', 'Moov Money', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'NE',
    name: 'Niger',
    currencyCode: 'XOF',
    phoneCode: '227',
    paymentMethods: ['Espèces', 'Orange Money', 'Moov Money', 'Airtel Money', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'BJ',
    name: 'Bénin',
    currencyCode: 'XOF',
    phoneCode: '229',
    paymentMethods: ['Espèces', 'MTN Mobile Money', 'Moov Money', 'Virement bancaire', 'Autre'],
  },
  {
    code: 'TG',
    name: 'Togo',
    currencyCode: 'XOF',
    phoneCode: '228',
    paymentMethods: ['Espèces', 'Moov Money', 'Orange Money', 'Virement bancaire', 'Autre'],
  },

  // Zone XAF (CEMAC) — 6 pays
  { code: 'CM', name: 'Cameroun', currencyCode: 'XAF', phoneCode: '237', paymentMethods: MOBILE_MONEY_CEMAC },
  { code: 'GA', name: 'Gabon', currencyCode: 'XAF', phoneCode: '241', paymentMethods: MOBILE_MONEY_CEMAC },
  { code: 'CG', name: 'Congo', currencyCode: 'XAF', phoneCode: '242', paymentMethods: MOBILE_MONEY_CEMAC },
  { code: 'TD', name: 'Tchad', currencyCode: 'XAF', phoneCode: '235', paymentMethods: MOBILE_MONEY_CEMAC },
  { code: 'CF', name: 'République centrafricaine', currencyCode: 'XAF', phoneCode: '236', paymentMethods: MOBILE_MONEY_CEMAC },
  { code: 'GQ', name: 'Guinée équatoriale', currencyCode: 'XAF', phoneCode: '240', paymentMethods: MOBILE_MONEY_CEMAC },

  // Autres devises propres — 8 pays
  { code: 'GN', name: 'Guinée', currencyCode: 'GNF', phoneCode: '224', paymentMethods: ['Espèces', 'Orange Money', 'Virement bancaire', 'Autre'] },
  { code: 'MR', name: 'Mauritanie', currencyCode: 'MRU', phoneCode: '222', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'CD', name: 'République démocratique du Congo', currencyCode: 'CDF', phoneCode: '243', paymentMethods: ['Espèces', 'Orange Money', 'Airtel Money', 'Virement bancaire', 'Autre'] },
  { code: 'RW', name: 'Rwanda', currencyCode: 'RWF', phoneCode: '250', paymentMethods: ['Espèces', 'MTN Mobile Money', 'Airtel Money', 'Virement bancaire', 'Autre'] },
  { code: 'BI', name: 'Burundi', currencyCode: 'BIF', phoneCode: '257', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'MG', name: 'Madagascar', currencyCode: 'MGA', phoneCode: '261', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'KM', name: 'Comores', currencyCode: 'KMF', phoneCode: '269', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'DJ', name: 'Djibouti', currencyCode: 'DJF', phoneCode: '253', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },

  // Maghreb — 3 pays
  { code: 'MA', name: 'Maroc', currencyCode: 'MAD', phoneCode: '212', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'DZ', name: 'Algérie', currencyCode: 'DZD', phoneCode: '213', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
  { code: 'TN', name: 'Tunisie', currencyCode: 'TND', phoneCode: '216', paymentMethods: ['Espèces', 'Virement bancaire', 'Autre'] },
]

export function findCountry(code: string | null): Country | undefined {
  return COUNTRIES.find((country) => country.code === code)
}
