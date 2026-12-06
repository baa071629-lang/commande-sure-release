import { test, expect } from '@playwright/test'
import { onboard } from './helpers'

/**
 * The statistics screen must never present insufficient data as if it were a meaningful result —
 * see StatsPage.tsx. These tests cover the three data regimes: none, exactly one data point, and
 * genuinely comparable data.
 */
test.describe('Statistics — intelligent empty states', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page)
  })

  async function openStats(page: import('@playwright/test').Page) {
    await page.getByRole('link', { name: 'Gestion', exact: true }).click()
    await page.getByText('Statistiques', { exact: true }).click()
  }

  test('zero orders: no misleading averages, no fake rankings', async ({ page }) => {
    await openStats(page)
    await expect(page.getByText('Aucun échec enregistré sur cette période.')).toBeVisible()
    await expect(page.getByText('Pas encore de données.').first()).toBeVisible()
    // Never two identical "best"/"worst" rankings of nothing.
    await expect(page.getByText('Produits les plus rentables')).not.toBeVisible()
  })

  test('a single product: one combined ranking, not a misleading best-vs-worst comparison', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByLabel('Nom du client').fill('Client Stats')
    await page.getByLabel('Téléphone').fill('770000055')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Nom du produit').fill('Produit Unique')
    await page.getByLabel('Prix vente').fill('5000')
    await page.getByLabel(/Coût de revient/).fill('2000')
    await page.getByText('Ajouter ce produit à la commande').click()
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Ville').fill('Dakar')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByText('Créer la commande', { exact: true }).click()

    await openStats(page)
    await expect(page.getByText('Rentabilité par produit')).toBeVisible()
    await expect(page.getByText('Un seul produit avec des données disponibles.')).toBeVisible()
    await expect(page.getByText('Produits les plus rentables')).not.toBeVisible()
    await expect(page.getByText('Produits les moins rentables')).not.toBeVisible()
  })

  test('two different products: a real best-vs-worst comparison is shown', async ({ page }) => {
    for (const [name, price, cost] of [
      ['Produit A', '10000', '2000'],
      ['Produit B', '3000', '2500'],
    ] as const) {
      await page.getByRole('link', { name: 'Commandes', exact: true }).click()
      await page.getByRole('link', { name: 'Commande', exact: true }).click()
      await page.getByLabel('Nom du client').fill('Client ' + name)
      await page.getByLabel('Téléphone').fill('77000006' + name.length)
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByLabel('Nom du produit').fill(name)
      await page.getByLabel('Prix vente').fill(price)
      await page.getByLabel(/Coût de revient/).fill(cost)
      await page.getByText('Ajouter ce produit à la commande').click()
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByLabel('Ville').fill('Dakar')
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByText('Créer la commande', { exact: true }).click()
    }

    await openStats(page)
    await expect(page.getByText('Produits les plus rentables')).toBeVisible()
    await expect(page.getByText('Produits les moins rentables')).toBeVisible()
    await expect(page.getByText('Rentabilité par produit')).not.toBeVisible()
  })

  test('a failed delivery shows a real average failure cost, not a misleading zero', async ({ page }) => {
    await page.getByRole('link', { name: 'Commandes', exact: true }).click()
    await page.getByRole('link', { name: 'Commande', exact: true }).click()
    await page.getByLabel('Nom du client').fill('Client Echec')
    await page.getByLabel('Téléphone').fill('770000077')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Nom du produit').fill('Produit')
    await page.getByLabel('Prix vente').fill('10000')
    await page.getByLabel(/Coût de revient/).fill('4000')
    await page.getByText('Ajouter ce produit à la commande').click()
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByLabel('Ville').fill('Dakar')
    await page.getByText('Suivant', { exact: true }).click()
    await page.getByText('Créer la commande', { exact: true }).click()

    await page.getByLabel('Livraison').selectOption({ label: 'Refusée' })
    await page.getByLabel('Devenir du produit').selectOption({ label: 'Perdu' })

    await openStats(page)
    await expect(page.getByText("Aucun échec enregistré sur cette période.")).not.toBeVisible()
    await expect(page.getByText(/4.000 FCFA/).first()).toBeVisible() // lost product: full cost of goods is the loss
  })

  test('the long explanation behind a statistic is hidden by default and expands on demand', async ({ page }) => {
    for (const [name, price, cost] of [
      ['Produit A', '10000', '2000'],
      ['Produit B', '3000', '2500'],
    ] as const) {
      await page.getByRole('link', { name: 'Commandes', exact: true }).click()
      await page.getByRole('link', { name: 'Commande', exact: true }).click()
      await page.getByLabel('Nom du client').fill('Client ' + name)
      await page.getByLabel('Téléphone').fill('77000008' + name.length)
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByLabel('Nom du produit').fill(name)
      await page.getByLabel('Prix vente').fill(price)
      await page.getByLabel(/Coût de revient/).fill(cost)
      await page.getByText('Ajouter ce produit à la commande').click()
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByLabel('Ville').fill('Dakar')
      await page.getByText('Suivant', { exact: true }).click()
      await page.getByText('Créer la commande', { exact: true }).click()
    }

    await openStats(page)
    const detail = page.getByText(/frais de livraison\/emballage\/pub répartis/)
    await expect(detail).not.toBeVisible()
    await page.getByText('Comment ce montant est calculé').click()
    await expect(detail).toBeVisible()
  })
})
