import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { onboard, createOrder } from './helpers'

/**
 * A refund (money genuinely given back) and voiding a mistaken payment are different operations —
 * see RefundSheet.tsx and TransactionPanel.tsx. These tests exercise the real rendered UI for both,
 * plus the safeguards around the refund amount (never more than what's actually collectible).
 */
test.describe('Refund workflow', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page)
    await createOrder(page) // 15 000 FCFA order, no payment yet — lands on the order detail page
  })

  const refundButton = (page: Page) => page.getByRole('button', { name: 'Rembourser le client' })
  const confirmRefundButton = (page: Page) => page.getByRole('button', { name: 'Confirmer le remboursement' })

  async function payInFull(page: Page) {
    await page.getByText('+ Ajouter', { exact: true }).click()
    await page.getByLabel("Type d'opération").selectOption({ label: 'Paiement intégral' })
    await page.getByLabel(/^Montant/).fill('15000')
    await page.getByText("Enregistrer l'opération").click()
    await expect(refundButton(page)).toBeVisible()
  }

  /** Confirms the open refund sheet and waits for it to fully close (not just for the toast). */
  async function confirmRefundAndWaitForClose(page: Page) {
    await confirmRefundButton(page).click()
    await expect(page.getByText('Remboursement enregistré', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }

  test('a full refund returns the entire collected amount and shows 0 remaining received', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    // The amount field is prefilled with the full refundable amount.
    await expect(page.getByLabel(/Montant à rembourser/)).toHaveValue('15000')
    await confirmRefundAndWaitForClose(page)
    await expect(page.getByText(/^0 FCFA$/).first()).toBeVisible()
  })

  test('a partial refund leaves the remainder as still-collected money', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('4000')
    await confirmRefundAndWaitForClose(page)
    await expect(page.getByText(/11.000 FCFA/).first()).toBeVisible() // 15000 − 4000
  })

  test('two consecutive partial refunds are both recorded and capped by what remains refundable', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('5000')
    await confirmRefundAndWaitForClose(page)

    // Second refund: the sheet's prefilled max must reflect the first refund already taken out.
    await refundButton(page).click()
    await expect(page.getByLabel(/Montant à rembourser/)).toHaveValue('10000') // 15000 − 5000
    await page.getByLabel(/Montant à rembourser/).fill('10000')
    await confirmRefundAndWaitForClose(page)

    // Nothing left to refund now, so the action disappears entirely.
    await expect(refundButton(page)).not.toBeVisible()
  })

  test('a refund exceeding what was actually collected is rejected, not silently capped', async ({ page }) => {
    await page.getByText('+ Ajouter', { exact: true }).click()
    await page.getByLabel("Type d'opération").selectOption({ label: 'Avance' })
    await page.getByLabel(/^Montant/).fill('3000')
    await page.getByText("Enregistrer l'opération").click()

    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('999999')
    await confirmRefundButton(page).click()
    await expect(page.getByText('Remboursement impossible', { exact: true })).toBeVisible()
    // The collected amount must stay exactly what it was — nothing silently deducted.
    await page.getByRole('dialog').getByText('Annuler', { exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText(/3.000 FCFA/).first()).toBeVisible()
  })

  test('voiding a mistaken payment is a different action from refunding it, and a refund that depends on it blocks the void', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('2000')
    await confirmRefundAndWaitForClose(page)

    // Voiding the original full payment would leave the refund with nothing to have come from.
    await page.getByText('Annuler', { exact: true }).first().click()
    await page.getByText("Confirmer l'annulation", { exact: true }).click()
    await expect(page.getByText(/dépendait de lui/).first()).toBeVisible()
  })

  test('submitting the refund twice in quick succession records it only once', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('1000')
    const confirm = confirmRefundButton(page)
    await Promise.all([confirm.click(), confirm.click({ force: true }).catch(() => {})])
    await expect(page.getByText('Remboursement enregistré', { exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await refundButton(page).click()
    await expect(page.getByLabel(/Montant à rembourser/)).toHaveValue('14000') // 15000 − 1000, not − 2000
  })

  test('a refund does not change the order delivery or confirmation status', async ({ page }) => {
    await payInFull(page)
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('15000')
    await confirmRefundAndWaitForClose(page)
    // Still "Nouvelle" — a refund is a financial event, not a status change.
    await expect(page.locator('span').filter({ hasText: 'Nouvelle' }).first()).toBeVisible()
  })

  test('the refund reason is recorded and shown distinctly from a payment reference', async ({ page }) => {
    // A payment with an explicit reference (a transaction identifier).
    await page.getByText('+ Ajouter', { exact: true }).click()
    await page.getByLabel("Type d'opération").selectOption({ label: 'Paiement intégral' })
    await page.getByLabel(/^Montant/).fill('15000')
    await page.getByLabel('Référence (optionnel)').fill('TXN-4471')
    await page.getByText("Enregistrer l'opération").click()
    await expect(refundButton(page)).toBeVisible()
    await expect(page.getByText(/TXN-4471/)).toBeVisible()

    // A refund with an explicit reason (an explanation, not an identifier).
    await refundButton(page).click()
    await page.getByLabel(/Montant à rembourser/).fill('2000')
    await page.getByLabel('Motif (optionnel)').fill('Produit défectueux')
    await confirmRefundAndWaitForClose(page)

    // Both the identifier and the explanation are visible, distinctly, in the payment history.
    await expect(page.getByText(/TXN-4471/)).toBeVisible()
    await expect(page.getByText(/Produit défectueux/).first()).toBeVisible()

    // The reason also surfaces in the refund sheet's "previous refunds" list.
    await refundButton(page).click()
    await expect(page.getByText(/Produit défectueux/).first()).toBeVisible()
  })
})
