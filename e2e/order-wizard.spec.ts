import { test, expect } from '@playwright/test'
import { onboard } from './helpers'

test.describe('Order creation wizard', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page)
  })

  // REGRESSION TEST for a confirmed, fixed production bug (see engineering report): tapping
  // "Suivant" on the Livraison step used to submit the order immediately, skipping the Paiement
  // step entirely. Root cause was the button's native `type` changing from "button" to "submit" at
  // the exact same screen position between renders — a real touch tap's press/release could land on
  // the freshly-swapped submit button. Fixed by keeping every wizard button permanently
  // `type="button"`. This test uses `.click()` (Playwright's default, full press+release at
  // coordinates — the same mechanism that originally reproduced the bug), repeated 5 times with
  // fresh data each time, to catch any reintroduction of the exact same race.
  test('reaches the Paiement step every time, never submitting early (5 repeated real clicks)', async ({ page }) => {
    for (let i = 0; i < 5; i++) {
      await page.getByRole('link', { name: 'Commandes', exact: true }).click()
      await page.getByRole('link', { name: 'Commande', exact: true }).click()
      await page.getByLabel('Nom du client').fill(`Client ${i}`)
      await page.getByLabel('Téléphone').fill(`77000000${i}`)
      await page.getByText('Suivant', { exact: true }).click()

      await page.getByLabel('Nom du produit').fill('Produit test')
      await page.getByLabel('Prix vente').fill('2000')
      await page.getByLabel(/Coût de revient/).fill('800')
      await page.getByText('Ajouter ce produit à la commande').click()
      await page.getByText('Suivant', { exact: true }).click()

      await page.getByLabel('Ville').fill('Dakar')
      await page.getByLabel('Quartier').fill('Médina')

      await page.getByText('Suivant', { exact: true }).click()
      await expect(page.getByText('Méthode de paiement')).toBeVisible()
      await expect(page.getByText('Créer la commande', { exact: true })).toBeVisible()

      await page.getByText('Créer la commande', { exact: true }).click()
      await expect(page.getByText(`Client ${i}`).first()).toBeVisible()
    }
  })

  test('creating an order with an initial payment produces the exact right balance', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByLabel('Nom du client').fill('Client Paiement')
    await page.getByLabel('Téléphone').fill('770009999')
    await page.getByText('Suivant', { exact: true }).click()

    await page.getByLabel('Nom du produit').fill('Robe')
    await page.getByLabel('Prix vente').fill('10000')
    await page.getByLabel(/Coût de revient/).fill('4000')
    await page.getByText('Ajouter ce produit à la commande').click()
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Ville').fill('Dakar')
    await page.getByText('Suivant', { exact: true }).click()

    await page.getByLabel(/Montant déjà reçu/).fill('4000')
    await page.getByText('Créer la commande', { exact: true }).click()

    await expect(page.getByText('Client Paiement').first()).toBeVisible()
    // 10 000 − 4 000 = 6 000 reste à payer — scoped to that exact row, not just "somewhere on screen".
    const resteARow = page.locator('div').filter({ hasText: /^Reste à payer/ }).last()
    await expect(resteARow).toContainText('6 000 FCFA')
  })

  test('submitting with no client information shows a clear error and creates nothing', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByText('Paiement', { exact: true }).click() // jump to the last step pill directly
    await page.getByText('Créer la commande', { exact: true }).click()

    // Matches both the visible toast and its screen-reader live-region duplicate — `.first()` is
    // fine here since both genuinely show the same real message, by design (accessibility announcement).
    await expect(page.getByText('Informations client manquantes').first()).toBeVisible()
    await expect(page.getByLabel('Nom du client')).toBeVisible() // bounced back to the Client step
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await expect(page.getByText('Aucune commande')).toBeVisible()
  })
})
