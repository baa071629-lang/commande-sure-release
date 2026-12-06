import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '../../components/ui'
import { COUNTRIES } from '../../domain/countries'
import { updateSettings } from '../../db/settingsRepo'

/**
 * Shown once, before anything else (even the PIN setup), when `settings.countryCode` is still
 * null. The country is the single source of truth for currency/phone-code/suggested payment
 * methods — the user never picks a currency directly, which is what prevents XOF and XAF from
 * ever being mixed up (each country maps to exactly one of the two, never both).
 */
export function CountrySetup() {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const lower = query.trim().toLowerCase()
    if (!lower) return COUNTRIES
    return COUNTRIES.filter((country) => country.name.toLowerCase().includes(lower))
  }, [query])

  async function handleSelect(countryCode: string) {
    const country = COUNTRIES.find((c) => c.code === countryCode)
    if (!country) return
    await updateSettings({
      countryCode: country.code,
      currencyCode: country.currencyCode,
      whatsappCountryCode: country.phoneCode,
      paymentMethods: country.paymentMethods,
    })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white px-6 py-10 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-sm">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Bienvenue sur Commande Sûre</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          Choisissez votre pays : la devise, l'indicatif téléphonique et les moyens de paiement habituels seront configurés
          automatiquement. Vous pourrez toujours les ajuster plus tard dans les réglages.
        </p>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher un pays..." className="pl-9" />
        </div>

        <div className="mt-4 flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
          {filtered.map((country) => (
            <button
              key={country.code}
              type="button"
              onClick={() => handleSelect(country.code)}
              className="flex items-center justify-between rounded-xl px-3 py-3 text-left active:bg-slate-100 dark:active:bg-slate-800"
            >
              <span className="font-medium text-slate-900 dark:text-white">{country.name}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{country.currencyCode}</span>
            </button>
          ))}
          {filtered.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-500 dark:text-slate-400">Aucun pays trouvé.</p>}
        </div>
      </div>
    </div>
  )
}
