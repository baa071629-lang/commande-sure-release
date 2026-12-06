import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui'
import { useConfirmDialog } from '../../components/ConfirmDialog'
import { db } from '../../db/schema'
import { archiveCustomer, createCustomer, listCustomers, updateCustomer } from '../../db/customersRepo'
import { COUNTRIES } from '../../domain/countries'
import { findPotentialDuplicate } from '../../domain/duplicateCustomer'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'

export function CustomerFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const existing = useLiveQuery(() => (id ? db.customers.get(id) : undefined), [id])
  const allCustomers = useLiveQuery(() => listCustomers()) ?? []
  const { confirm, dialog } = useConfirmDialog()

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [secondPhone, setSecondPhone] = useState('')
  const [countryCode, setCountryCode] = useState<string | null>(null)
  const [city, setCity] = useState('')
  const [neighborhood, setNeighborhood] = useState('')
  const [address, setAddress] = useState('')
  const [landmark, setLandmark] = useState('')
  const [notes, setNotes] = useState('')

  // Confirmed real bug fixed (same root cause as ProductFormPage/OrderFormPage/ExpenseFormPage):
  // depending on `existing` itself re-ran this effect — silently discarding an in-progress edit —
  // any time the live query re-fired a new object reference for the SAME record. `existing?.id`
  // only (re-)populates the form when editing starts or the id genuinely changes; the "new
  // customer, follow the app's default country" branch still re-runs on every settings change.
  useEffect(() => {
    if (existing) {
      setName(existing.name)
      setPhone(existing.phone)
      setSecondPhone(existing.secondPhone)
      setCountryCode(existing.countryCode)
      setCity(existing.city)
      setNeighborhood(existing.neighborhood)
      setAddress(existing.address)
      setLandmark(existing.landmark)
      setNotes(existing.notes)
    } else {
      setCountryCode(settings.countryCode)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id, settings.countryCode])

  const duplicate = findPotentialDuplicate(allCustomers, phone, id)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const data = {
      name: name.trim(),
      phone: phone.trim(),
      secondPhone: secondPhone.trim(),
      countryCode,
      city: city.trim(),
      neighborhood: neighborhood.trim(),
      address: address.trim(),
      landmark: landmark.trim(),
      notes,
    }
    if (id && !existing) {
      toast({ title: 'Client introuvable', description: "Ce client n'existe plus. Aucun doublon n'a été créé.", variant: 'error' })
      return
    }
    try {
      if (id && existing) {
        await updateCustomer(id, data)
        navigate(`/clients/${id}`)
      } else {
        const customer = await createCustomer(data)
        navigate(`/clients/${customer.id}`)
      }
    } catch (error) {
      toast({
        title: 'Enregistrement impossible',
        description: error instanceof Error ? error.message : 'Vérifiez le stockage de l\'appareil et réessayez.',
        variant: 'error',
      })
    }
  }

  async function handleArchive() {
    if (!id) return
    const confirmed = await confirm({
      title: 'Archiver ce client',
      description: "Il n'apparaîtra plus dans vos listes, mais son historique de commandes reste intact et consultable.",
      confirmLabel: 'Archiver',
      destructive: true,
    })
    if (!confirmed) return
    await archiveCustomer(id)
    navigate('/clients')
  }

  return (
    <div className="pb-6">
      {dialog}
      <PageHeader title={id ? 'Modifier le client' : 'Nouveau client'} back />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
        <Card className="flex flex-col gap-4">
          <Field label="Nom complet">
            <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Ex: Fatou Diop" />
          </Field>
          <Field label="Téléphone">
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} required placeholder="Ex: 77 123 45 67" inputMode="tel" />
          </Field>
          {duplicate && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300">
              Un client avec ce numéro existe déjà :{' '}
              <Link to={`/clients/${duplicate.id}`} className="font-semibold underline">
                {duplicate.name}
              </Link>
              . Vous pouvez quand même continuer si c'est volontaire.
            </div>
          )}
          <Field label="Deuxième numéro (optionnel)">
            <Input value={secondPhone} onChange={(event) => setSecondPhone(event.target.value)} placeholder="Ex: numéro d'un proche" inputMode="tel" />
          </Field>
          <Field label="Pays">
            <Select value={countryCode ?? ''} onChange={(event) => setCountryCode(event.target.value || null)}>
              <option value="">Non précisé</option>
              {COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ville">
            <Input value={city} onChange={(event) => setCity(event.target.value)} placeholder="Ex: Dakar" />
          </Field>
          <Field label="Quartier">
            <Input value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)} placeholder="Ex: Sacré-Cœur" />
          </Field>
          <Field label="Adresse précise">
            <Textarea value={address} onChange={(event) => setAddress(event.target.value)} />
          </Field>
          <Field label="Repère à proximité (optionnel)">
            <Input value={landmark} onChange={(event) => setLandmark(event.target.value)} placeholder="Ex: en face de la pharmacie" />
          </Field>
          <Field label="Notes internes">
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Informations utiles sur ce client" />
          </Field>
        </Card>
        <Button type="submit" disabled={Boolean(id && !existing)}>{id ? 'Enregistrer les modifications' : 'Ajouter le client'}</Button>
        {id && (
          <Button type="button" variant="danger" onClick={handleArchive}>
            Archiver le client
          </Button>
        )}
      </form>
    </div>
  )
}
