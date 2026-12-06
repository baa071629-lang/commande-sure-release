import type { Page } from '@playwright/test'

/**
 * Every test gets its own isolated browser context (fresh storage) automatically from
 * `@playwright/test` — this is the real first-launch screen every time, not a shortcut around it.
 * Sénégal (XOF, zero decimal digits, displayed as "FCFA") is the fixed test country so every
 * monetary assertion across the whole suite stays predictable.
 *
 * A PIN is mandatory immediately after country selection, with no way to skip it — a real
 * behavior discovered by actually running the app, not by reading `PinGate.tsx` in isolation (see
 * the engineering report). Every test that needs the app usable must go through it.
 */
export async function onboard(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByPlaceholder('Rechercher un pays...').fill('Sénégal')
  await page.getByText('Sénégal', { exact: true }).click()

  await page.getByText('Créez votre code PIN').waitFor()
  for (const digit of '1234') await page.getByText(digit, { exact: true }).first().click()
  await page.getByText('Confirmez votre code PIN').waitFor()
  for (const digit of '1234') await page.getByText(digit, { exact: true }).first().click()

  await page.getByText('Tableau de bord').waitFor()
}

/** Creates one order — "Sac à main" × 1 at 15 000, cost 6 000 — for tests whose actual subject is something else (payments, stats...). */
export async function createOrder(page: Page, customerName = 'Moussa Fall', phone = '781234567'): Promise<void> {
  await page.getByRole('link', { name: 'Commande', exact: true }).click()
  await page.getByLabel('Nom du client').fill(customerName)
  await page.getByLabel('Téléphone').fill(phone)
  await page.getByText('Suivant', { exact: true }).click()

  await page.getByLabel('Nom du produit').fill('Sac à main')
  await page.getByLabel('Prix vente').fill('15000')
  await page.getByLabel(/Coût de revient/).fill('6000')
  await page.getByText('Ajouter ce produit à la commande').click()
  await page.getByText('Suivant', { exact: true }).click()

  await page.getByLabel('Ville').fill('Dakar')
  await page.getByText('Suivant', { exact: true }).click()

  await page.getByText('Méthode de paiement').waitFor()
  await page.getByText('Créer la commande', { exact: true }).click()
  await page.getByText(customerName).first().waitFor()
}
