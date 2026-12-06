import { Sun, Moon, Smartphone } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Card, Field, Input, Select } from '../../components/ui'
import { EditableList } from '../../components/EditableList'
import { useSettings } from '../../hooks/useSettings'
import { updateSettings } from '../../db/settingsRepo'
import { CURRENCIES } from '../../domain/currencies'
import { COUNTRIES, findCountry } from '../../domain/countries'

function handleCountryChange(code: string) {
  const country = findCountry(code)
  if (!country) return
  // Changing the country later only updates currency/phone-code defaults — it never silently
  // overwrites the seller's own customized payment methods list once they've edited it.
  updateSettings({ countryCode: country.code, currencyCode: country.currencyCode, whatsappCountryCode: country.phoneCode })
}

const THEME_OPTIONS = [
  { value: 'light' as const, label: 'Clair', icon: Sun },
  { value: 'dark' as const, label: 'Sombre', icon: Moon },
  { value: 'system' as const, label: 'Auto', icon: Smartphone },
]

export function SettingsPage() {
  const settings = useSettings()

  return (
    <div className="pb-6">
      <PageHeader title="Réglages" back />
      <div className="flex flex-col gap-4 p-4">
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Apparence</h2>
          <div className="grid grid-cols-3 gap-2">
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => updateSettings({ theme: value })}
                className={`flex flex-col items-center gap-1.5 rounded-xl border py-3 text-sm font-medium transition-colors ${
                  settings.theme === value
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-900/30 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Mode d'affichage</h2>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'simple' as const, label: 'Simple' },
                { value: 'advanced' as const, label: 'Avancé' },
              ]
            ).map(({ value, label }) => (
              <button
                key={value}
                type="button"
                onClick={() => updateSettings({ uiMode: value })}
                className={`flex flex-col items-center gap-1 rounded-xl border py-3 text-sm font-medium transition-colors ${
                  settings.uiMode === value
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-900/30 dark:text-emerald-300'
                    : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Le mode simple cache les champs rarement utilisés (frais de livraison supplémentaires, dates, publicité, autres frais) dans le
            formulaire de commande. Le mode avancé affiche tous les champs.
          </p>
        </Card>

        <Card className="flex flex-col gap-4">
          <Field label="Nom de l'activité">
            <Input
              value={settings.businessName}
              onChange={(event) => updateSettings({ businessName: event.target.value })}
              placeholder="Ex: Boutique Aïcha"
            />
          </Field>
          <Field label="Pays">
            <Select value={settings.countryCode ?? ''} onChange={(event) => handleCountryChange(event.target.value)}>
              <option value="" disabled>
                Choisir un pays
              </option>
              {COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Devise">
            <Select
              value={settings.currencyCode}
              onChange={(event) => updateSettings({ currencyCode: event.target.value })}
            >
              {CURRENCIES.map((currency) => (
                <option key={currency.code} value={currency.code}>
                  {currency.label}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            S'applique aux nouvelles commandes. Les commandes déjà créées gardent la devise utilisée à leur création — elles ne sont
            jamais réaffichées dans une autre devise. Le tableau de bord et les statistiques n'additionnent que les commandes dans la
            devise actuelle.
          </p>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-slate-900 dark:text-white">WhatsApp</h2>
          <Field label="Indicatif pays par défaut">
            <Input
              value={settings.whatsappCountryCode}
              onChange={(event) => updateSettings({ whatsappCountryCode: event.target.value.replace(/\D/g, '') })}
              placeholder="Ex: 221 pour le Sénégal"
              inputMode="numeric"
            />
          </Field>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajouté automatiquement devant les numéros de téléphone qui n'incluent pas déjà un indicatif, pour que le lien WhatsApp
            fonctionne correctement.
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Sources de commande</h2>
          <EditableList
            items={settings.orderSources}
            onChange={(orderSources) => updateSettings({ orderSources })}
            placeholder="Ajouter une source (ex: Snapchat)"
          />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Méthodes de paiement</h2>
          <EditableList
            items={settings.paymentMethods}
            onChange={(paymentMethods) => updateSettings({ paymentMethods })}
            placeholder="Ajouter une méthode"
          />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Livreurs / sociétés de livraison</h2>
          <EditableList
            items={settings.deliveryCouriers}
            onChange={(deliveryCouriers) => updateSettings({ deliveryCouriers })}
            placeholder="Ajouter un livreur"
          />
        </Card>
      </div>
    </div>
  )
}
