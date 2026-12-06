import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Card, Field, Input } from '../../components/ui'
import { listCustomers } from '../../db/customersRepo'
import { findPotentialDuplicate } from '../../domain/duplicateCustomer'
import type { Customer, CustomerSnapshot } from '../../domain/types'

export function CustomerPicker({
  customerId,
  snapshot,
  onSelectCustomer,
  onChangeSnapshot,
  onClearCustomer,
}: {
  customerId: string | null
  snapshot: CustomerSnapshot
  onSelectCustomer: (customer: Customer) => void
  onChangeSnapshot: (snapshot: CustomerSnapshot) => void
  onClearCustomer: () => void
}) {
  const [query, setQuery] = useState('')
  // Confirmed real performance issue fixed: this used to run a SEPARATE live query re-hitting
  // IndexedDB on every keystroke (searchCustomers), despite `allCustomers` right below already
  // holding the exact same full list in memory for duplicate detection — two queries for one list.
  const allCustomers = useLiveQuery(() => listCustomers()) ?? []
  const lowerQuery = query.trim().toLowerCase()
  const matches =
    lowerQuery.length >= 2
      ? allCustomers.filter((customer) => customer.name.toLowerCase().includes(lowerQuery) || customer.phone.includes(lowerQuery))
      : []
  const duplicate = findPotentialDuplicate(allCustomers, snapshot.phone)

  if (customerId) {
    return (
      <Card className="flex items-center justify-between">
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{snapshot.name}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{snapshot.phone}</p>
        </div>
        <button type="button" onClick={onClearCustomer} className="text-sm font-medium text-slate-500 dark:text-slate-400 underline">
          Changer
        </button>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label="Rechercher un client existant">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou téléphone..." />
      </Field>
      {matches.length > 0 && (
        <div className="flex flex-col gap-1 rounded-xl border border-slate-100 dark:border-slate-800">
          {matches.map((customer) => (
            <button
              key={customer.id}
              type="button"
              onClick={() => {
                onSelectCustomer(customer)
                setQuery('')
              }}
              className="flex items-center justify-between px-3 py-2 text-left active:bg-slate-50 dark:active:bg-slate-800"
            >
              <span className="font-medium text-slate-900 dark:text-white">{customer.name}</span>
              <span className="text-sm text-slate-500 dark:text-slate-400">{customer.phone}</span>
            </button>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Ou renseignez un nouveau client ci-dessous :</p>
      <Field label="Nom du client">
        <Input value={snapshot.name} onChange={(event) => onChangeSnapshot({ ...snapshot, name: event.target.value })} required />
      </Field>
      <Field label="Téléphone">
        <Input
          value={snapshot.phone}
          onChange={(event) => onChangeSnapshot({ ...snapshot, phone: event.target.value })}
          inputMode="tel"
          required
        />
      </Field>
      {duplicate && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300">
          Un client avec ce numéro existe déjà : <span className="font-semibold">{duplicate.name}</span>. Cherchez-le ci-dessus pour éviter un
          doublon, ou continuez si c'est volontaire.
        </div>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">Adresse à renseigner à l'étape Livraison.</p>
    </div>
  )
}
