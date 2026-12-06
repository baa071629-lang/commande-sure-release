import { test, expect } from '@playwright/test'

test.describe('First launch & onboarding', () => {
  test('selecting a country configures the app and requires a mandatory PIN before reaching the dashboard', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('Bienvenue sur Commande Sûre')).toBeVisible()

    // Country search actually filters the list, not just a decorative input.
    await page.getByPlaceholder('Rechercher un pays...').fill("Côte d'Ivoire")
    await expect(page.getByText("Côte d'Ivoire")).toBeVisible()
    await expect(page.getByText('Sénégal')).not.toBeVisible()
    await page.getByPlaceholder('Rechercher un pays...').fill('Sénégal')
    await page.getByText('Sénégal', { exact: true }).click()

    // Confirmed real behavior (found by running the app, not reading the code): a PIN is
    // mandatory right after country selection, with no skip option.
    await expect(page.getByText('Créez votre code PIN')).toBeVisible()
    for (const digit of '1234') await page.getByText(digit, { exact: true }).first().click()
    await expect(page.getByText('Confirmez votre code PIN')).toBeVisible()
    for (const digit of '1234') await page.getByText(digit, { exact: true }).first().click()

    await expect(page.getByText('Tableau de bord')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Commandes', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Clients', exact: true })).toBeVisible()
  })

  test('a mismatched PIN confirmation restarts the creation step instead of silently accepting a different code', async ({ page }) => {
    await page.goto('/')
    await page.getByPlaceholder('Rechercher un pays...').fill('Sénégal')
    await page.getByText('Sénégal', { exact: true }).click()
    await expect(page.getByText('Créez votre code PIN')).toBeVisible()
    for (const digit of '1234') await page.getByText(digit, { exact: true }).first().click()
    await expect(page.getByText('Confirmez votre code PIN')).toBeVisible()
    for (const digit of '9999') await page.getByText(digit, { exact: true }).first().click()

    await expect(page.getByText(/ne correspondent pas/)).toBeVisible()
    await expect(page.getByText('Créez votre code PIN')).toBeVisible()
  })
})
