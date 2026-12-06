import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { ItemsEditor } from './ItemsEditor'
import { Toaster } from '../../components/Toaster'
import { useToastStore } from '../../store/toastStore'
import { db } from '../../db/schema'
import { createProduct } from '../../db/productsRepo'
import type { OrderItem } from '../../domain/types'

afterEach(async () => {
  cleanup()
  useToastStore.setState({ toasts: [] })
  await db.products.clear()
})

function ControlledEditor() {
  const [items, setItems] = useState<OrderItem[]>([])
  return (
    <>
      <Toaster />
      <ItemsEditor items={items} currencyCode="XOF" onChange={setItems} />
    </>
  )
}

function renderEditor() {
  return render(<ControlledEditor />)
}

describe('ItemsEditor — manually entered item price (confirmed real bug fixed: an empty price used to be accepted and saved as 0)', () => {
  it('rejects adding a manually entered item with an EMPTY selling price', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    // "Prix vente" left empty on purpose.
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/Prix vente invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects a negative manually entered selling price', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: '-5000' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/Prix vente invalide/)).toBeInTheDocument()
  })

  it('accepts a valid manually entered price and adds the item', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: '5000' } })
    fireEvent.change(screen.getByLabelText('Coût de revient'), { target: { value: '2000' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/1 × Écharpe/)).toBeInTheDocument()
  })
})

describe('ItemsEditor — manually entered item cost (issue 6: a blank cost must not silently become 0)', () => {
  it('rejects adding a manually entered item with an EMPTY cost', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: '5000' } })
    // "Coût de revient" left empty on purpose.
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/Coût de revient par unité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects a price × quantity combination exceeding Number.MAX_SAFE_INTEGER, even though price and quantity are each individually safe (issue 9)', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: String(Number.MAX_SAFE_INTEGER) } })
    fireEvent.change(screen.getByLabelText('Coût de revient'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '2' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/Montant total trop élevé/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('accepts an explicit cost of 0', () => {
    renderEditor()
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: '5000' } })
    fireEvent.change(screen.getByLabelText('Coût de revient'), { target: { value: '0' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))

    expect(screen.getByText(/1 × Écharpe/)).toBeInTheDocument()
  })
})

describe('ItemsEditor — quantity (confirmed real bug fixed: "Math.max(1, Number(y) || 1)" silently accepted decimals and silently turned negative/zero/empty into 1)', () => {
  function fillNameAndPrice() {
    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Écharpe' } })
    const [priceInput] = screen.getAllByPlaceholderText('0')
    fireEvent.change(priceInput, { target: { value: '5000' } })
    fireEvent.change(screen.getByLabelText('Coût de revient'), { target: { value: '0' } })
  }

  it('accepts a quantity of 1', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '1' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/1 × Écharpe/)).toBeInTheDocument()
  })

  it('accepts a quantity of 5', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '5' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/5 × Écharpe/)).toBeInTheDocument()
  })

  it('rejects a decimal quantity (1.5) — never silently truncated or accepted as-is', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects a quantity of 0 — never silently turned into 1', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '0' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects a negative quantity (-2) — never silently turned into 1', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '-2' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects an empty or garbage quantity — never silently turned into 1', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('rejects a quantity exceeding Number.MAX_SAFE_INTEGER — confirmed via Number.isSafeInteger, matching the backup schema bound exactly', () => {
    renderEditor()
    fillNameAndPrice()
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: String(Number.MAX_SAFE_INTEGER + 1000) } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument()
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })
})

describe('ItemsEditor — catalog product currency mismatch (confirmed real bug fixed: a product\'s raw price used to be re-interpreted under the order\'s currency regardless of the product\'s own)', () => {
  it('refuses to select a catalog product priced in a DIFFERENT currency than the order, and shows a clear error', async () => {
    await createProduct({
      name: 'Produit EUR',
      description: '',
      imageDataUrl: null,
      currencyCode: 'EUR',
      currencyAssumed: false,
      purchaseCost: 10,
      sellingPrice: 20,
      packagingCost: 0,
      category: '',
      quantity: 5,
      archived: false,
    })
    renderEditor() // hardcoded to currencyCode="XOF"
    await screen.findByText(/Produit EUR/)

    const select = screen.getByLabelText('Choisir dans le catalogue (optionnel)')
    const option = screen.getByText(/Produit EUR \(en EUR, incompatible\)/) as HTMLOptionElement
    expect(option.disabled).toBe(true)

    fireEvent.change(select, { target: { value: option.value } })

    await waitFor(() => expect(screen.getByText(/Devise incompatible/)).toBeInTheDocument())
    // Nothing was auto-filled — the manual fields stay empty.
    expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('')
  })

  it('selects normally when the catalog product matches the order\'s currency', async () => {
    await createProduct({
      name: 'Produit XOF',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 5,
      archived: false,
    })
    renderEditor()
    await screen.findByText('Produit XOF')

    const select = screen.getByLabelText('Choisir dans le catalogue (optionnel)')
    fireEvent.change(select, { target: { value: (screen.getByText('Produit XOF') as HTMLOptionElement).value } })

    await waitFor(() => expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('Produit XOF'))
    expect(screen.queryByText(/Devise incompatible/)).not.toBeInTheDocument()
  })
})
