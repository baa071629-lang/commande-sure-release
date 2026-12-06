import { test, expect } from '@playwright/test'
import { onboard } from './helpers'

/**
 * These tests verify that amounts shown on screen react correctly and exactly to user input —
 * complementing (not replacing) the unit tests in `src/domain/*.test.ts`, which verify the same
 * formulas in isolation. Here we confirm the REAL rendered UI reflects them, live, per FINANCIAL_RULES.md.
 */
test.describe('Financial calculations react correctly to live input', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page)
  })

  test('order subtotal updates immediately as products are added, then reflects a billed delivery fee', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByLabel('Nom du client').fill('Client Calc')
    await page.getByLabel('Téléphone').fill('770000010')
    await page.getByText('Suivant', { exact: true }).click()

    await expect(page.getByText(/Sous-total produits/)).toBeVisible()
    await expect(page.getByText('0 FCFA').first()).toBeVisible()

    await page.getByLabel('Nom du produit').fill('Produit A')
    await page.getByLabel('Prix vente').fill('3000')
    await page.getByLabel(/Coût de revient/).fill('1000')
    await page.getByLabel('Qté').fill('2')
    await page.getByText('Ajouter ce produit à la commande').click()
    // Matches both "Sous-total produits" and "Total à payer" (equal at this point, no delivery fee yet).
    await expect(page.getByText(/6.000 FCFA/).first()).toBeVisible() // 3000 × 2

    await page.getByLabel('Nom du produit').fill('Produit B')
    await page.getByLabel('Prix vente').fill('1500')
    await page.getByLabel(/Coût de revient/).fill('500')
    await page.getByText('Ajouter ce produit à la commande').click()
    await expect(page.getByText(/7.500 FCFA/).first()).toBeVisible() // 6000 + 1500

    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Ville').fill('Dakar')
    await page.getByLabel(/Livraison facturée au client/).fill('500')

    await page.getByText('Produits', { exact: true }).click() // step pill, back to see the running total
    await expect(page.getByText(/8.000 FCFA/)).toBeVisible() // 7500 + 500

    await page.getByText('Livraison', { exact: true }).click()
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel(/Montant déjà reçu/).fill('8000')
    await page.getByText('Créer la commande', { exact: true }).click()

    // Final order detail: cost = (1000×2)+(500×1) = 2500; profit = 8000 − 2500 = 5500 (both the
    // estimated and the realized profit rows show it, since no operational cost is engaged yet).
    // These live inside the collapsible "Détail de la rentabilité" breakdown — open it first.
    await page.getByText('Détail de la rentabilité', { exact: true }).click()
    await expect(page.getByText(/2.500 FCFA/)).toBeVisible()
    await expect(page.getByText(/5.500 FCFA/).first()).toBeVisible()
    await expect(page.getByText('Payée')).toBeVisible()
  })

  test('a partial refund reduces the collected amount by exactly the refunded sum', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByLabel('Nom du client').fill('Client Remb')
    await page.getByLabel('Téléphone').fill('770000011')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Nom du produit').fill('Produit')
    await page.getByLabel('Prix vente').fill('10000')
    await page.getByLabel(/Coût de revient/).fill('4000')
    await page.getByText('Ajouter ce produit à la commande').click()
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Ville').fill('Dakar')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel(/Montant déjà reçu/).fill('10000')
    await page.getByText('Créer la commande', { exact: true }).click()

    await page.getByText('Rembourser le client', { exact: true }).click()
    await page.getByLabel(/Montant à rembourser/).fill('1000')
    await page.getByText('Confirmer le remboursement', { exact: true }).click()

    await expect(page.getByText(/9.000 FCFA/).first()).toBeVisible() // 10000 − 1000
  })

  test('editing a catalog product price updates what is shown, and only that', async ({ page }) => {
    await page.getByRole('link', { name: 'Gestion', exact: true }).click()
    await page.getByText('Catalogue produits').click()
    await page.getByText('Ajouter un produit').click()
    await page.getByLabel('Nom du produit').fill('Produit Edit')
    await page.getByLabel(/Coût de revient/).fill('1000')
    await page.getByLabel(/Prix de vente/).fill('5000')
    await page.getByText('Ajouter le produit', { exact: true }).click()
    await expect(page.getByText(/5.000 FCFA/)).toBeVisible()

    await page.getByText('Produit Edit').click()
    await page.getByLabel(/Prix de vente/).fill('9000')
    await page.getByText('Enregistrer les modifications').click()

    await expect(page.getByText(/9.000 FCFA/)).toBeVisible()
    await expect(page.getByText(/5.000 FCFA/)).not.toBeVisible()
  })
})
