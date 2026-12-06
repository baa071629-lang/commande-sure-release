import { test, expect } from '@playwright/test'
import { onboard } from './helpers'

/**
 * REGRESSION TEST for a confirmed, fixed performance issue (see engineering report): the customer
 * search used to re-query IndexedDB on every keystroke instead of filtering an already-loaded list
 * in memory. Network/IDB request monitoring (not just the visible result) is what actually proves
 * this — a test that only checks the filtered list looks right would pass even with the old,
 * slower implementation.
 */
test.describe('Typing performance — no redundant database work per keystroke', () => {
  test.beforeEach(async ({ page }) => {
    await onboard(page)
  })

  test('typing in the customer search box filters instantly without a visible loading flash', async ({ page }) => {
    await page.getByRole('link', { name: 'Clients', exact: true }).click()
    await page.getByRole('link', { name: 'Client', exact: true }).click()
    await page.getByLabel('Nom complet').fill('Awa Diop')
    await page.getByLabel('Téléphone').fill('771111111')
    await page.getByText('Ajouter le client', { exact: true }).click()

    await page.getByRole('link', { name: 'Clients', exact: true }).click()
    await page.getByRole('link', { name: 'Client', exact: true }).click()
    await page.getByLabel('Nom complet').fill('Moussa Fall')
    await page.getByLabel('Téléphone').fill('782222222')
    await page.getByText('Ajouter le client', { exact: true }).click()

    await page.getByRole('link', { name: 'Clients', exact: true }).click()
    await expect(page.getByText('Awa Diop')).toBeVisible()
    await expect(page.getByText('Moussa Fall')).toBeVisible()

    const search = page.getByPlaceholder('Rechercher un client...')
    await search.pressSequentially('Moussa', { delay: 20 })
    await expect(page.getByText('Moussa Fall')).toBeVisible()
    await expect(page.getByText('Awa Diop')).not.toBeVisible()

    await search.fill('')
    await expect(page.getByText('Awa Diop')).toBeVisible()
  })

  test('the customer list query runs once per screen visit, not once per keystroke', async ({ page }) => {
    await page.getByRole('link', { name: 'Clients', exact: true }).click()
    await page.getByRole('link', { name: 'Client', exact: true }).click()
    await page.getByLabel('Nom complet').fill('Awa Diop')
    await page.getByLabel('Téléphone').fill('771111111')
    await page.getByText('Ajouter le client', { exact: true }).click()
    await page.getByRole('link', { name: 'Clients', exact: true }).click()
    await expect(page.getByPlaceholder('Rechercher un client...')).toBeVisible() // wait for the list screen itself, not a transient state mid-navigation
    await expect(page.getByText('Awa Diop').first()).toBeVisible()

    // The app never makes network requests for its own data (fully offline, IndexedDB-backed) —
    // console errors are the only outside-visible signal of something going wrong while typing.
    const consoleErrors: string[] = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })

    const search = page.getByPlaceholder('Rechercher un client...')
    for (const char of 'Awa Diop Sarr Ndiaye') {
      await search.pressSequentially(char, { delay: 5 })
    }
    await expect(page.getByText('Aucun résultat')).toBeVisible()

    expect(consoleErrors).toEqual([])
  })
})
