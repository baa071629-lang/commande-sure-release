import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button, Field, Input, Select } from '../../components/ui'
import { listActiveProducts } from '../../db/productsRepo'
import { formatMoney, parseAmount, toInputString } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { toast } from '../../store/toastStore'
import type { OrderItem } from '../../domain/types'

export function ItemsEditor({
  items,
  onChange,
  currencyCode,
}: {
  items: OrderItem[]
  onChange: (items: OrderItem[]) => void
  currencyCode: string
}) {
  const products = useLiveQuery(() => listActiveProducts()) ?? []
  const [productId, setProductId] = useState('')
  const [name, setName] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [cost, setCost] = useState('')
  const [quantity, setQuantity] = useState('1')

  function handleSelectProduct(selectedId: string) {
    const product = products.find((candidate) => candidate.id === selectedId)
    // Confirmed real bug fixed: a catalog product's price used to be re-interpreted under the
    // ORDER's currency regardless of what currency the product itself was actually priced in — a
    // raw integer with no currency of its own silently meant something different. A product priced
    // in a different currency than this order is refused outright rather than mixed in wrong.
    if (product && product.currencyCode !== currencyCode) {
      setProductId('')
      toast({
        title: 'Devise incompatible',
        description: `"${product.name}" est enregistré en ${product.currencyCode}, pas en ${currencyCode} (la devise de cette commande). Changez la devise de la commande, ou ajoutez cet article manuellement avec le bon montant.`,
        variant: 'error',
      })
      return
    }
    setProductId(selectedId)
    if (product) {
      setName(product.name)
      setSellingPrice(toInputString(product.sellingPrice, currencyCode))
      setCost(toInputString(product.purchaseCost, currencyCode))
    } else {
      setName('')
      setSellingPrice('')
      setCost('')
    }
  }

  function addItem() {
    if (!name.trim()) return
    for (const [label, value, constraint] of [
      ['Prix vente', sellingPrice, 'positive'],
      // 'nonNegativeRequired': a blank cost must not silently become 0 — that would understate
      // this line's real cost in every profitability calculation without the seller ever noticing.
      // Zero stays available, but only when explicitly typed.
      ['Coût de revient par unité', cost, 'nonNegativeRequired'],
    ] as const) {
      const error = validateAmountInput(value, currencyCode, constraint)
      if (error) {
        toast({ title: `${label} invalide`, description: error, variant: 'error' })
        return
      }
    }
    // Confirmed real bug fixed: `Math.max(1, Number(quantity) || 1)` silently accepted a decimal
    // (1.5 stays 1.5) and silently turned a negative, zero, empty, or garbage quantity into 1 —
    // never telling the seller their order line was wrong. `Number.isSafeInteger` (not just
    // `Number.isInteger`) also rejects a value beyond `Number.MAX_SAFE_INTEGER` outright, matching
    // the same upper bound the backup schema enforces for a NEW entry (`schemas.ts`'s
    // `legacyCompatibleQuantity` only accepts an unsafe/decimal value for an already-existing
    // legacy order read from a backup — never for something freshly typed here).
    const parsedQuantity = Number(quantity)
    if (!Number.isSafeInteger(parsedQuantity) || parsedQuantity <= 0) {
      toast({ title: 'Quantité invalide', description: 'La quantité doit être un nombre entier strictement supérieur à zéro.', variant: 'error' })
      return
    }
    const parsedSellingPrice = parseAmount(sellingPrice, currencyCode)
    const parsedCost = parseAmount(cost, currencyCode)
    // Confirmed real gap fixed: each individual amount/quantity was already checked on its own, but
    // their PRODUCT (what every total/profit calculation actually uses) was never checked — two
    // individually "safe" numbers can still multiply past `Number.MAX_SAFE_INTEGER`, after which
    // floating-point arithmetic silently loses precision instead of erroring. Rejected outright here,
    // at the point of entry, rather than producing a wrong total somewhere downstream.
    if (!Number.isSafeInteger(parsedSellingPrice * parsedQuantity) || !Number.isSafeInteger(parsedCost * parsedQuantity)) {
      toast({
        title: 'Montant total trop élevé',
        description: 'Le prix (ou le coût) multiplié par la quantité dépasse la limite gérée de façon fiable. Réduisez la quantité ou le montant unitaire.',
        variant: 'error',
      })
      return
    }
    const item: OrderItem = {
      productId: productId || null,
      name: name.trim(),
      unitSellingPrice: parsedSellingPrice,
      unitCost: parsedCost,
      quantity: parsedQuantity,
    }
    onChange([...items, item])
    setProductId('')
    setName('')
    setSellingPrice('')
    setCost('')
    setQuantity('1')
  }

  function removeItem(index: number) {
    onChange(items.filter((_, itemIndex) => itemIndex !== index))
  }

  return (
    <div className="flex flex-col gap-3">
      {items.map((item, index) => (
        <div key={index} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              {item.quantity} × {item.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatMoney(item.unitSellingPrice, currencyCode)} / unité · coût {formatMoney(item.unitCost, currencyCode)}
            </p>
          </div>
          <button type="button" onClick={() => removeItem(index)} className="text-sm font-medium text-red-600">
            Retirer
          </button>
        </div>
      ))}
      {items.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">Aucun produit ajouté.</p>}

      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-200 p-3 dark:border-slate-700">
        <Field label="Choisir dans le catalogue (optionnel)">
          <Select value={productId} onChange={(event) => handleSelectProduct(event.target.value)}>
            <option value="">— Produit manuel —</option>
            {products.map((product) => (
              <option key={product.id} value={product.id} disabled={product.currencyCode !== currencyCode}>
                {product.name}
                {product.currencyCode !== currencyCode ? ` (en ${product.currencyCode}, incompatible)` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nom du produit">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nom de l'article" />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Prix vente">
            <Input inputMode="decimal" value={sellingPrice} onChange={(event) => setSellingPrice(event.target.value)} placeholder="0" />
          </Field>
          <Field label="Coût de revient">
            <Input inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="" />
          </Field>
          <Field label="Qté">
            <Input inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          </Field>
        </div>
        <Button type="button" variant="secondary" onClick={addItem}>
          Ajouter ce produit à la commande
        </Button>
      </div>
    </div>
  )
}
