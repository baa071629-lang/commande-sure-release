import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ProductFormPage } from './ProductFormPage'
import { Toaster } from '../../components/Toaster'
import { useToastStore } from '../../store/toastStore'
import { db } from '../../db/schema'
import { createProduct } from '../../db/productsRepo'

afterEach(async () => {
  cleanup()
  useToastStore.setState({ toasts: [] })
  await db.products.clear()
})

function renderForm() {
  return render(
    <MemoryRouter initialEntries={['/plus/catalogue/nouveau']}>
      <Toaster />
      <Routes>
        <Route path="/plus/catalogue/nouveau" element={<ProductFormPage />} />
        <Route path="/plus/catalogue" element={<div>Liste du catalogue</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

function renderEditForm(productId: string) {
  return render(
    <MemoryRouter initialEntries={[`/plus/catalogue/${productId}`]}>
      <Toaster />
      <Routes>
        <Route path="/plus/catalogue/:id" element={<ProductFormPage />} />
        <Route path="/plus/catalogue" element={<div>Liste du catalogue</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

function fillName() {
  fireEvent.change(screen.getByPlaceholderText('Ex: Robe wax'), { target: { value: 'Robe' } })
}

function fillCost(value: string) {
  fireEvent.change(screen.getByLabelText(/Coût de revient/), { target: { value } })
}

function fillPrice(value: string) {
  fireEvent.change(screen.getByLabelText(/Prix de vente/), { target: { value } })
}

describe('ProductFormPage — negative amounts rejected at the form boundary (confirmed real bug fixed)', () => {
  it('rejects a negative selling price and does not save the product', async () => {
    renderForm()
    fillName()
    fillPrice('-20000')
    fillCost('5000')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Prix de vente invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('rejects a negative purchase cost', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('-5000')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Coût de revient par unité invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('rejects a selling price of exactly zero — not a valid sale', async () => {
    renderForm()
    fillName()
    fillPrice('0')
    fillCost('5000')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Prix de vente invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('rejects an EMPTY selling price — confirmed real bug fixed (used to silently save as 0)', async () => {
    renderForm()
    fillName()
    // Selling price left untouched (empty) — only the name and purchase cost are filled in.
    fillCost('5000')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Prix de vente invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('rejects an EMPTY purchase cost — confirmed real gap fixed: a blank cost must never silently become 0 for a value that materially affects profit', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    // Cost of goods left untouched (empty) on purpose.
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Coût de revient par unité invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('accepts a zero purchase cost EXPLICITLY ENTERED (a free sample is a legitimate case) alongside a valid positive selling price', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('0')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(async () => expect(await db.products.count()).toBe(1))
    await waitFor(() => expect(screen.getByText('Liste du catalogue')).toBeInTheDocument())
  })

  it('rejects a negative quantity — confirmed real bug fixed (used to be accepted as-is, "Number(quantity) || 0" has no sign check)', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('5000')
    fireEvent.change(screen.getByLabelText(/Quantité en boutique/), { target: { value: '-5' } })
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('rejects a non-integer quantity', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('5000')
    fireEvent.change(screen.getByLabelText(/Quantité en boutique/), { target: { value: '2.5' } })
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('accepts a quantity of exactly zero (out of stock is a valid, common state)', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('5000')
    fireEvent.change(screen.getByLabelText(/Quantité en boutique/), { target: { value: '0' } })
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(async () => expect(await db.products.count()).toBe(1))
    const saved = (await db.products.toArray())[0]
    expect(saved.quantity).toBe(0)
  })

  it('rejects a quantity exceeding Number.MAX_SAFE_INTEGER — confirmed via Number.isSafeInteger, matching the backup schema bound exactly', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('5000')
    fireEvent.change(screen.getByLabelText(/Quantité en boutique/), { target: { value: String(Number.MAX_SAFE_INTEGER + 1000) } })
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(() => expect(screen.getByText(/Quantité invalide/)).toBeInTheDocument())
    expect(await db.products.count()).toBe(0)
  })

  it('a new product is saved with the currently selected app currency and currencyAssumed: false', async () => {
    renderForm()
    fillName()
    fillPrice('20000')
    fillCost('5000')
    fireEvent.click(screen.getByText('Ajouter le produit'))

    await waitFor(async () => expect(await db.products.count()).toBe(1))
    const saved = (await db.products.toArray())[0]
    expect(saved.currencyCode).toBe('XOF')
    expect(saved.currencyAssumed).toBe(false)
  })
})

describe('ProductFormPage — editing an existing product preserves its OWN currency, never the app\'s current one (confirmed real bug fixed)', () => {
  it('loads an existing EUR product\'s amounts using EUR formatting, not the app\'s current XOF setting', async () => {
    const product = await createProduct({
      name: 'Montre',
      description: '',
      imageDataUrl: null,
      currencyCode: 'EUR',
      currencyAssumed: false,
      purchaseCost: 1000, // 10.00 EUR (2 decimals)
      sellingPrice: 2500,
      packagingCost: 0,
      category: '',
      quantity: 3,
      archived: false,
    })
    renderEditForm(product.id)
    await waitFor(() => expect((screen.getByLabelText(/Coût de revient/) as HTMLInputElement).value).toBe('10.00'))
  })

  it('shows a one-time "devise à vérifier" notice for a product migrated with an assumed currency', async () => {
    const product = await createProduct({
      name: 'Ancien produit',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: true,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 1,
      archived: false,
    })
    renderEditForm(product.id)
    await waitFor(() => expect(screen.getByText(/n'a pas pu être déterminée avec certitude/i)).toBeInTheDocument())
  })

  it('requires explicit confirmation before changing an existing product\'s currency, and clears the "devise à vérifier" notice once saved', async () => {
    const product = await createProduct({
      name: 'Ancien produit',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: true,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 1,
      archived: false,
    })
    renderEditForm(product.id)
    await screen.findByDisplayValue('Ancien produit')

    fireEvent.change(screen.getByLabelText('Devise de ce produit'), { target: { value: 'XAF' } })
    fireEvent.click(screen.getByText('Enregistrer les modifications'))

    await screen.findByText('Changer la devise de ce produit ?')
    fireEvent.click(screen.getByText('Changer la devise et enregistrer'))

    await waitFor(() => expect(screen.getByText('Liste du catalogue')).toBeInTheDocument())
    const saved = await db.products.get(product.id)
    expect(saved?.currencyCode).toBe('XAF')
    expect(saved?.currencyAssumed).toBe(false)
    // The raw amount is NOT converted — it's the exact same integer, now just interpreted as XAF.
    expect(saved?.purchaseCost).toBe(4000)
  })

  it('cancelling the currency-change confirmation leaves the product completely untouched', async () => {
    const product = await createProduct({
      name: 'Produit',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 0,
      category: '',
      quantity: 1,
      archived: false,
    })
    renderEditForm(product.id)
    await screen.findByDisplayValue('Produit')

    fireEvent.change(screen.getByLabelText('Devise de ce produit'), { target: { value: 'XAF' } })
    fireEvent.click(screen.getByText('Enregistrer les modifications'))

    await screen.findByText('Changer la devise de ce produit ?')
    fireEvent.click(screen.getByText('Annuler'))

    const saved = await db.products.get(product.id)
    expect(saved?.currencyCode).toBe('XOF')
  })
})
