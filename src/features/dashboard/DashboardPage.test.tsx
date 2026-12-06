import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DashboardPage } from './DashboardPage'
import { db } from '../../db/schema'
import { createOrder } from '../../db/ordersRepo'
import type { NewOrder } from '../../db/ordersRepo'

afterEach(async () => {
  cleanup()
  await db.orders.clear()
  await db.customers.clear()
  await db.counters.clear()
  await db.expenses.clear()
  await db.settings.clear()
})

const BASE_ORDER: NewOrder = {
  customerId: null,
  customerSnapshot: { name: 'Client', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
  items: [{ productId: null, name: 'Robe', unitSellingPrice: 10000, unitCost: 4000, quantity: 1 }],
  source: 'WhatsApp',
  confirmationStatus: 'pending',
  deliveryStatus: 'new',
  paymentMethod: '',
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
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  )
}

function statCardValue(label: string): string | null | undefined {
  return screen.getByText(label).previousElementSibling?.textContent
}

describe('DashboardPage — declined confirmations excluded from projections and counted separately (confirmed real bug fixed)', () => {
  it('revenueProjected ("Ventes en cours") excludes a declined-confirmation order even though deliveryStatus is still "new"', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'new' })
    renderDashboard()
    const label = await screen.findByText('Ventes en cours (si tout se passe bien)')
    await waitFor(() => expect(label.nextElementSibling?.textContent).toMatch(/^0\s*FCFA$/))
  })

  it('revenueProjected includes a normal pending order', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'pending', deliveryStatus: 'new' })
    renderDashboard()
    const label = await screen.findByText('Ventes en cours (si tout se passe bien)')
    await waitFor(() => expect(label.nextElementSibling?.textContent).toMatch(/^10\s*000\s*FCFA$/))
  })

  it('a declined-confirmation order is counted as "Confirmation refusée", not as "En attente"', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'new' })
    renderDashboard()
    await screen.findByText('Confirmation refusée')
    await waitFor(() => expect(statCardValue('Confirmation refusée')).toBe('1'))
    await waitFor(() => expect(statCardValue('En attente')).toBe('0'))
  })

  it('does not show the "Confirmation refusée" card at all when there is no such order', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'pending', deliveryStatus: 'new' })
    renderDashboard()
    await waitFor(() => expect(statCardValue('En attente')).toBe('1'))
    expect(screen.queryByText('Confirmation refusée')).not.toBeInTheDocument()
  })

  it('a delivered order keeps counting as "Livrées" even if its confirmationStatus is later "declined" — a real sale is never hidden', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'delivered' })
    renderDashboard()
    await screen.findByText('Livrées')
    await waitFor(() => expect(statCardValue('Livrées')).toBe('1'))
    expect(screen.queryByText('Confirmation refusée')).not.toBeInTheDocument()
  })
})
