import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OrderFormPage } from './OrderFormPage'
import { db } from '../../db/schema'
import { getSettings, updateSettings } from '../../db/settingsRepo'
import { createOrder } from '../../db/ordersRepo'
import { createProduct } from '../../db/productsRepo'

afterEach(async () => {
  await db.orders.clear()
  await db.customers.clear()
  await db.counters.clear()
  await db.settings.clear()
  await db.products.clear()
})

function renderWizard() {
  return render(
    <MemoryRouter initialEntries={['/commandes/nouvelle']}>
      <Routes>
        <Route path="/commandes/nouvelle" element={<OrderFormPage />} />
        <Route path="/commandes/:id" element={<div>Fiche commande ouverte</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('OrderFormPage — four-step wizard', () => {
  it('starts on the "Client" step and only shows the Produits/Livraison/Paiement fields once navigated to', () => {
    renderWizard()
    expect(screen.getByText('Source de la commande')).toBeInTheDocument()
    expect(screen.queryByText('Aucun produit ajouté.')).not.toBeInTheDocument()
    expect(screen.queryByText('Statut de livraison')).not.toBeInTheDocument()
  })

  it('"Suivant" moves forward one step at a time, and "Précédent" moves back', () => {
    renderWizard()
    fireEvent.click(screen.getByText('Suivant'))
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Suivant'))
    expect(screen.getByText('Statut de livraison')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Précédent'))
    expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument()
  })

  it('clicking a step pill jumps directly to that step', () => {
    renderWizard()
    fireEvent.click(screen.getByText('Paiement'))
    expect(screen.getByText('Méthode de paiement')).toBeInTheDocument()
  })

  it('submitting without a product jumps back to the Produits step and shows an error toast, without creating an order', async () => {
    renderWizard()
    fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: 'Awa Diop' } })
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '771234567' } })
    fireEvent.click(screen.getByText('Paiement'))
    fireEvent.click(screen.getByText('Créer la commande'))

    await waitFor(() => expect(screen.getByText('Aucun produit ajouté.')).toBeInTheDocument())
    expect(await db.orders.count()).toBe(0)
  })

  it('submitting without any client info jumps back to the Client step first, even if other steps are also incomplete', async () => {
    renderWizard()
    fireEvent.click(screen.getByText('Paiement'))
    fireEvent.click(screen.getByText('Créer la commande'))

    await waitFor(() => expect(screen.getByText('Source de la commande')).toBeInTheDocument())
    expect(await db.orders.count()).toBe(0)
  })

  it('completing all four steps creates the order and navigates to its detail page', async () => {
    renderWizard()

    fireEvent.change(screen.getByLabelText('Nom du client'), { target: { value: 'Awa Diop' } })
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '771234567' } })
    fireEvent.click(screen.getByText('Suivant'))

    fireEvent.change(screen.getByPlaceholderText("Nom de l'article"), { target: { value: 'Robe wax' } })
    fireEvent.change(screen.getByLabelText('Prix vente'), { target: { value: '10000' } })
    fireEvent.change(screen.getByLabelText('Coût de revient'), { target: { value: '4000' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    expect(screen.getByText(/Robe wax/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Suivant'))
    fireEvent.click(screen.getByText('Suivant'))
    expect(screen.getByText('Méthode de paiement')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Créer la commande'))

    await waitFor(async () => expect(await db.orders.count()).toBe(1))
    const order = (await db.orders.toArray())[0]
    expect(order.customerSnapshot.name).toBe('Awa Diop')
    expect(order.items).toHaveLength(1)
    await waitFor(() => expect(screen.getByText('Fiche commande ouverte')).toBeInTheDocument())
  })
})

describe('OrderFormPage — simple vs advanced mode', () => {
  it('simple mode (the default) hides rarely-needed fields on the Livraison and Client steps', async () => {
    await getSettings() // seeds the default settings row, which defaults to uiMode: 'simple'
    renderWizard()

    fireEvent.click(screen.getByText('Livraison'))
    expect(screen.queryByText('Frais de livraison supplémentaires (FCFA)')).not.toBeInTheDocument()
    expect(screen.queryByText('Publicité (FCFA)')).not.toBeInTheDocument()
    expect(screen.queryByText('Autres frais (FCFA)')).not.toBeInTheDocument()
    expect(screen.queryByText('Expédition')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Client'))
    expect(screen.queryByText('Notes internes')).not.toBeInTheDocument()
  })

  it('advanced mode shows every field', async () => {
    await getSettings()
    await updateSettings({ uiMode: 'advanced' })
    renderWizard()

    fireEvent.click(screen.getByText('Livraison'))
    await waitFor(() => expect(screen.getByText('Frais de livraison supplémentaires (FCFA)')).toBeInTheDocument())
    expect(screen.getByText('Publicité (FCFA)')).toBeInTheDocument()
    expect(screen.getByText('Autres frais (FCFA)')).toBeInTheDocument()
    expect(screen.getByText('Expédition')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Client'))
    expect(screen.getByText('Notes internes')).toBeInTheDocument()
  })
})

describe('OrderFormPage — payment method suggestion', () => {
  it('pre-selects the payment method used most often in past orders, on a brand-new order only', async () => {
    await getSettings()
    for (const method of ['Mobile Money', 'Mobile Money', 'Espèces']) {
      await createOrder({
        customerId: null,
        customerSnapshot: { name: 'X', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
        items: [],
        source: 'WhatsApp',
        confirmationStatus: 'pending',
        deliveryStatus: 'new',
        paymentMethod: method,
        currencyCode: 'XOF',
        transactions: [],
        deliveryFeeCharged: 0,
        deliveryCost: 0,
        additionalDeliveryCosts: 0,
        packagingCost: 0,
        advertisingAllocation: 0,
        additionalExpenses: 0,
        courier: '',
        dispatchDate: null,
        deliveryDate: null,
        returnDate: null,
        refusalReason: '',
        returnRecovery: null,
        notes: '',
      })
    }

    renderWizard()
    fireEvent.click(screen.getByText('Paiement'))
    await waitFor(() => expect(screen.getByLabelText('Méthode de paiement')).toHaveValue('Mobile Money'))
  })
})

describe('OrderFormPage — packaging cost suggestion (issue 7: confirmed real bug fixed, used to copy only the FIRST selected product\'s packaging cost, ignoring quantity and every other item)', () => {
  it('suggests the deterministic sum of each item\'s own packaging cost × quantity, not just the first product selected', async () => {
    await createProduct({
      name: 'Robe',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 200,
      category: '',
      quantity: 10,
      archived: false,
    })
    await createProduct({
      name: 'Sac',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 1000,
      sellingPrice: 3000,
      packagingCost: 500,
      category: '',
      quantity: 10,
      archived: false,
    })

    renderWizard()
    fireEvent.click(screen.getByText('Suivant'))

    const select = screen.getByLabelText('Choisir dans le catalogue (optionnel)')
    fireEvent.change(select, { target: { value: (await screen.findByText('Robe') as HTMLOptionElement).value } })
    await waitFor(() => expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('Robe'))
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '3' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    await screen.findByText(/3 × Robe/)

    fireEvent.change(select, { target: { value: (screen.getByText('Sac') as HTMLOptionElement).value } })
    await waitFor(() => expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('Sac'))
    fireEvent.change(screen.getByLabelText('Qté'), { target: { value: '2' } })
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    await screen.findByText(/2 × Sac/)

    fireEvent.click(screen.getByText('Suivant')) // Produits → Livraison
    // (200 × 3) + (500 × 2) = 1600 — not just 200 × 3 = 600 from the first product alone.
    await waitFor(() => expect(screen.getByLabelText(/Emballage/)).toHaveValue('1600'))
  })

  it('stops auto-suggesting once the seller manually edits the packaging cost themselves', async () => {
    await createProduct({
      name: 'Robe',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 4000,
      sellingPrice: 10000,
      packagingCost: 200,
      category: '',
      quantity: 10,
      archived: false,
    })
    await createProduct({
      name: 'Sac',
      description: '',
      imageDataUrl: null,
      currencyCode: 'XOF',
      currencyAssumed: false,
      purchaseCost: 1000,
      sellingPrice: 3000,
      packagingCost: 500,
      category: '',
      quantity: 10,
      archived: false,
    })

    renderWizard()
    fireEvent.click(screen.getByText('Suivant'))

    const select = screen.getByLabelText('Choisir dans le catalogue (optionnel)')
    fireEvent.change(select, { target: { value: (await screen.findByText('Robe') as HTMLOptionElement).value } })
    await waitFor(() => expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('Robe'))
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    await screen.findByText(/1 × Robe/)

    fireEvent.click(screen.getByText('Suivant'))
    await waitFor(() => expect(screen.getByLabelText(/Emballage/)).toHaveValue('200'))
    fireEvent.change(screen.getByLabelText(/Emballage/), { target: { value: '9999' } })

    fireEvent.click(screen.getByText('Précédent'))
    const reopenedSelect = await screen.findByLabelText('Choisir dans le catalogue (optionnel)')
    fireEvent.change(reopenedSelect, { target: { value: (await screen.findByText('Sac') as HTMLOptionElement).value } })
    await waitFor(() => expect(screen.getByPlaceholderText("Nom de l'article")).toHaveValue('Sac'))
    fireEvent.click(screen.getByText('Ajouter ce produit à la commande'))
    await screen.findByText(/1 × Sac/)

    fireEvent.click(screen.getByText('Suivant'))
    expect(screen.getByLabelText(/Emballage/)).toHaveValue('9999')
  })
})
