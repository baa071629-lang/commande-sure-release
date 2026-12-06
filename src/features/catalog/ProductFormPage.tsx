import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui'
import { useConfirmDialog } from '../../components/ConfirmDialog'
import { db } from '../../db/schema'
import { createProduct, deleteProduct, updateProduct } from '../../db/productsRepo'
import { currencyDisplayLabel, parseAmount, toInputString } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { COUNTRIES } from '../../domain/countries'
import { resizeImageToDataUrl } from '../../lib/imageResize'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'

const SUPPORTED_CURRENCIES = Array.from(new Set(COUNTRIES.map((country) => country.currencyCode))).sort()

export function ProductFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const existing = useLiveQuery(() => (id ? db.products.get(id) : undefined), [id])
  const { confirm, dialog } = useConfirmDialog()

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  // A product's own currency — NOT necessarily the app's current `settings.currencyCode`. Defaults
  // to the app's current currency for a brand-new product; an existing product keeps its own
  // recorded currency (see `Product.currencyCode`'s doc comment for why this matters).
  const [currencyCode, setCurrencyCode] = useState(settings.currencyCode)
  const [currencyAssumed, setCurrencyAssumed] = useState(false)
  const [purchaseCost, setPurchaseCost] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [packagingCost, setPackagingCost] = useState('')
  const [quantity, setQuantity] = useState('0')
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null)

  // For a NEW product, keep following the app's current currency setting — `useState`'s initial
  // value only runs once, so without this a brand-new product created before `useSettings()`'s live
  // query has resolved would get stuck on the fallback currency instead of the real one.
  useEffect(() => {
    if (!existing) setCurrencyCode(settings.currencyCode)
  }, [settings.currencyCode, existing])

  // Confirmed real bug fixed: depending on `existing` itself (not just its id) re-ran this effect
  // — and silently overwrote every field with the database's last-SAVED values, discarding
  // whatever the seller had already typed — any time the live query re-fired with a new object
  // reference for the SAME record (e.g. an unrelated write elsewhere touching the products table).
  // Depending on `existing?.id` instead means this only (re-)populates the form when editing
  // actually starts, or when navigating to a genuinely different product — never mid-edit.
  useEffect(() => {
    if (!existing) return
    setName(existing.name)
    setDescription(existing.description)
    setCategory(existing.category)
    setCurrencyCode(existing.currencyCode)
    setCurrencyAssumed(existing.currencyAssumed)
    setPurchaseCost(toInputString(existing.purchaseCost, existing.currencyCode))
    setSellingPrice(toInputString(existing.sellingPrice, existing.currencyCode))
    setPackagingCost(toInputString(existing.packagingCost, existing.currencyCode))
    setQuantity(String(existing.quantity))
    setImageDataUrl(existing.imageDataUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id])

  async function handleImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const resized = await resizeImageToDataUrl(file)
      setImageDataUrl(resized)
    } catch (error) {
      toast({
        title: 'Photo non enregistrée',
        description: error instanceof Error ? error.message : "Impossible de charger cette image.",
        variant: 'error',
      })
    } finally {
      event.target.value = ''
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    for (const [label, value, constraint] of [
      // 'nonNegativeRequired': a cost materially affects the profit calculation — 0 is a legitimate
      // explicit value (a free sample), but leaving the field blank is not, see `AmountConstraint`.
      ["Coût de revient par unité", purchaseCost, 'nonNegativeRequired'],
      ['Prix de vente', sellingPrice, 'positive'],
      ["Coût d'emballage", packagingCost, 'nonNegative'],
    ] as const) {
      const error = validateAmountInput(value, currencyCode, constraint)
      if (error) {
        toast({ title: `${label} invalide`, description: error, variant: 'error' })
        return
      }
    }
    // Quantity is an indicative stock count, not a currency amount — validated on its own, separate
    // from `validateAmountInput`. Confirmed real gap fixed: this used to be `Number(quantity) || 0`,
    // which silently accepted a negative or non-integer value (e.g. "-5" parses to a truthy -5) and
    // only caught outright garbage ("abc" → NaN → 0). `Number.isSafeInteger` also rejects a value
    // beyond `Number.MAX_SAFE_INTEGER`, matching the bound `ProductSchema.quantity` enforces on import.
    const parsedQuantity = quantity.trim() === '' ? 0 : Number(quantity)
    if (!Number.isSafeInteger(parsedQuantity) || parsedQuantity < 0) {
      toast({ title: 'Quantité invalide', description: 'La quantité doit être un nombre entier, zéro ou positif.', variant: 'error' })
      return
    }

    // Changing an EXISTING product's currency never converts its stored amounts — it only changes
    // how they're interpreted from now on. Confirmed real gap fixed: this used to happen silently
    // (the form always formatted/parsed using the app's current currency, regardless of what the
    // product itself was actually priced in). Explicit confirmation is required before proceeding.
    if (existing && existing.currencyCode !== currencyCode) {
      const confirmed = await confirm({
        title: 'Changer la devise de ce produit ?',
        description: `Les montants (${toInputString(existing.purchaseCost, existing.currencyCode)} ${currencyDisplayLabel(existing.currencyCode)}, etc.) ne seront PAS convertis — ils seront simplement considérés comme exprimés en ${currencyDisplayLabel(currencyCode)} à partir de maintenant. Vérifiez que les montants affichés sont corrects avant de continuer.`,
        confirmLabel: 'Changer la devise et enregistrer',
        destructive: true,
      })
      if (!confirmed) return
    }

    const data = {
      name: name.trim(),
      description: description.trim(),
      category: category.trim(),
      currencyCode,
      // Saving through this form, with the currency field visible and editable, counts as the
      // seller having had the chance to verify it — `currencyAssumed` only ever describes a
      // product nobody has reviewed since the v8 migration guessed its currency.
      currencyAssumed: false,
      purchaseCost: parseAmount(purchaseCost, currencyCode),
      sellingPrice: parseAmount(sellingPrice, currencyCode),
      packagingCost: parseAmount(packagingCost, currencyCode),
      quantity: parsedQuantity,
      imageDataUrl,
      archived: existing?.archived ?? false,
    }
    if (id && !existing) {
      toast({ title: 'Produit introuvable', description: "Ce produit n'existe plus. Aucun doublon n'a été créé.", variant: 'error' })
      return
    }
    try {
      if (id && existing) {
        await updateProduct(id, data)
      } else {
        await createProduct(data)
      }
      navigate('/plus/catalogue')
    } catch (error) {
      toast({
        title: 'Enregistrement impossible',
        description: error instanceof Error ? error.message : 'Vérifiez le stockage de l\'appareil et réessayez.',
        variant: 'error',
      })
    }
  }

  async function handleDelete() {
    if (!id) return
    const confirmed = await confirm({
      title: 'Supprimer ce produit',
      description: 'Cette action est définitive et ne peut pas être annulée.',
      confirmLabel: 'Supprimer',
      destructive: true,
    })
    if (!confirmed) return
    const outcome = await deleteProduct(id)
    if (outcome === 'archived') {
      toast({
        title: 'Produit archivé',
        description: "Ce produit est référencé dans au moins une commande : il a été archivé (plus proposé pour une nouvelle commande) au lieu d'être supprimé, pour ne pas affecter l'historique.",
        variant: 'default',
      })
    }
    navigate('/plus/catalogue')
  }

  return (
    <div className="pb-6">
      {dialog}
      <PageHeader title={id ? 'Modifier le produit' : 'Nouveau produit'} back />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
        <Card className="flex flex-col gap-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 self-start">
            {imageDataUrl ? (
              <img src={imageDataUrl} alt="" className="h-28 w-28 rounded-xl object-cover" />
            ) : (
              <span className="flex h-28 w-28 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 text-slate-500 dark:text-slate-400 dark:border-slate-700">
                <Camera className="h-6 w-6" strokeWidth={1.5} />
                <span className="text-xs font-medium">Ajouter une photo</span>
              </span>
            )}
            <input type="file" accept="image/*" onChange={handleImage} className="hidden" />
          </label>
          <Field label="Nom du produit">
            <Input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Ex: Robe wax" />
          </Field>
          <Field label="Catégorie">
            <Input value={category} onChange={(event) => setCategory(event.target.value)} placeholder="Ex: Vêtements" />
          </Field>
          <Field label="Description">
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
        </Card>

        {currencyAssumed && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            La devise de ce produit n'a pas pu être déterminée avec certitude lors d'une mise à jour de l'application — {currencyDisplayLabel(currencyCode)}
            {' '}a été supposée par défaut. Vérifiez que les montants ci-dessous sont corrects, puis enregistrez pour confirmer.
          </p>
        )}

        <Card className="flex flex-col gap-4">
          <Field label="Devise de ce produit">
            <Select value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value)}>
              {SUPPORTED_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {currencyDisplayLabel(code)}
                </option>
              ))}
            </Select>
          </Field>
          <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">
            Les montants ci-dessous sont toujours exprimés dans la devise de ce produit, pas nécessairement celle actuellement
            sélectionnée dans les réglages.
          </p>
        </Card>

        <Card className="grid grid-cols-2 gap-4">
          <Field label={`Coût de revient par unité (${currencyDisplayLabel(currencyCode)})`}>
            <Input
              inputMode="decimal"
              value={purchaseCost}
              onChange={(event) => setPurchaseCost(event.target.value)}
              placeholder="0"
            />
          </Field>
          <Field label={`Prix de vente (${currencyDisplayLabel(currencyCode)})`}>
            <Input
              inputMode="decimal"
              value={sellingPrice}
              onChange={(event) => setSellingPrice(event.target.value)}
              placeholder="0"
            />
          </Field>
          <Field label={`Coût d'emballage habituel (${currencyDisplayLabel(currencyCode)})`}>
            <Input inputMode="decimal" value={packagingCost} onChange={(event) => setPackagingCost(event.target.value)} placeholder="0" />
          </Field>
          <Field label="Quantité en boutique (indicative)">
            <Input inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          </Field>
        </Card>
        <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">
          Le coût de revient (achat ou fabrication) est obligatoire — l'emballage et la livraison sont des coûts séparés, ajoutés par
          commande. La quantité est indicative : elle n'est pas automatiquement déduite lors des commandes. Modifiez-la vous-même si
          besoin.
        </p>

        <Button type="submit" disabled={Boolean(id && !existing)}>{id ? 'Enregistrer les modifications' : 'Ajouter le produit'}</Button>
        {id && (
          <Button type="button" variant="danger" onClick={handleDelete}>
            Supprimer le produit
          </Button>
        )}
      </form>
    </div>
  )
}
