import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ExpenseFormPage } from './ExpenseFormPage'
import { Toaster } from '../../components/Toaster'
import { useToastStore } from '../../store/toastStore'
import { db } from '../../db/schema'
import { createExpense } from '../../db/expensesRepo'
import type { Settings } from '../../domain/types'

const SETTINGS: Settings = {
  id: 1,
  businessName: '',
  countryCode: 'SN',
  currencyCode: 'XOF',
  pinHash: null,
  pinSalt: null,
  pinKdfIterations: null,
  pinFailedAttempts: 0,
  pinLockedUntil: null,
  orderSources: [],
  paymentMethods: [],
  deliveryCouriers: [],
  whatsappCountryCode: '',
  theme: 'system',
  uiMode: 'simple',
  createdAt: 0,
  updatedAt: 0,
}

afterEach(async () => {
  cleanup()
  useToastStore.setState({ toasts: [] })
  await db.expenses.clear()
  await db.settings.clear()
})

function renderNewForm() {
  return render(
    <MemoryRouter initialEntries={['/plus/depenses/nouvelle']}>
      <Toaster />
      <Routes>
        <Route path="/plus/depenses/nouvelle" element={<ExpenseFormPage />} />
        <Route path="/plus/depenses" element={<div>Liste des dépenses</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

function renderEditForm(expenseId: string) {
  return render(
    <MemoryRouter initialEntries={[`/plus/depenses/${expenseId}`]}>
      <Toaster />
      <Routes>
        <Route path="/plus/depenses/:id" element={<ExpenseFormPage />} />
        <Route path="/plus/depenses" element={<div>Liste des dépenses</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ExpenseFormPage — editing an existing expense preserves its OWN currency (confirmed real bug fixed)', () => {
  it('a new expense uses the app\'s CURRENT currency', async () => {
    await db.settings.put({ ...SETTINGS, currencyCode: 'XAF' })
    renderNewForm()
    // Let the live settings query actually resolve before interacting — otherwise the component's
    // `currencyCode` state would still reflect the generic fallback, not the real settings row this
    // test just wrote (both happen to display identically as "FCFA", so no visible text tells them
    // apart — an explicit flush is needed instead).
    await waitFor(() => new Promise((resolve) => setTimeout(resolve, 0)))
    fireEvent.change(screen.getByLabelText(/Montant/), { target: { value: '5000' } })
    fireEvent.click(screen.getByText('Ajouter la dépense'))

    await waitFor(async () => expect(await db.expenses.count()).toBe(1))
    const saved = (await db.expenses.toArray())[0]
    expect(saved.currencyCode).toBe('XAF')
  })

  it('editing an existing expense PRESERVES its original currency even after the app\'s currency changed', async () => {
    await db.settings.put(SETTINGS) // app currency: XOF
    const expense = await createExpense({
      amount: 4000, // recorded while the app's currency was XAF — a 2-decimal amount would be misread as XOF otherwise
      currencyCode: 'XAF',
      category: 'transport',
      date: Date.parse('2024-06-01'),
      description: '',
      orderId: null,
    })
    // The app's currency has since changed to XOF — editing must NOT reinterpret the old amount as XOF.
    renderEditForm(expense.id)
    await waitFor(() => expect((screen.getByLabelText(/Montant/) as HTMLInputElement).value).toBe('4000'))

    fireEvent.click(screen.getByText('Enregistrer les modifications'))

    await waitFor(() => expect(screen.getByText('Liste des dépenses')).toBeInTheDocument())
    const saved = await db.expenses.get(expense.id)
    expect(saved?.currencyCode).toBe('XAF') // never silently overwritten with the app's current XOF
    expect(saved?.amount).toBe(4000) // the raw amount is untouched
  })

  it('shows a warning when an expense\'s currency differs from the app\'s current one', async () => {
    await db.settings.put(SETTINGS) // app currency: XOF
    const expense = await createExpense({
      amount: 4000,
      currencyCode: 'XAF',
      category: 'transport',
      date: Date.parse('2024-06-01'),
      description: '',
      orderId: null,
    })
    renderEditForm(expense.id)
    await waitFor(() => expect(screen.getByText(/devise actuellement sélectionnée/i)).toBeInTheDocument())
  })
})
