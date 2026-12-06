import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DeliveriesPage } from './DeliveriesPage'
import { db } from '../../db/schema'
import { createOrder } from '../../db/ordersRepo'
import type { NewOrder } from '../../db/ordersRepo'

afterEach(async () => {
  cleanup()
  await db.orders.clear()
  await db.customers.clear()
  await db.counters.clear()
})

const BASE_ORDER: NewOrder = {
  customerId: null,
  customerSnapshot: { name: 'Awa Diop', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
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

function renderDeliveries() {
  return render(
    <MemoryRouter>
      <DeliveriesPage />
    </MemoryRouter>,
  )
}

describe('DeliveriesPage — declined confirmations (issue 10, confirmed real bug fixed)', () => {
  it('excludes a declined-confirmation order from the "En cours" (active) list even though deliveryStatus is still active', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'preparing' })
    renderDeliveries()
    await waitFor(() => expect(screen.getByText('Aucune livraison')).toBeInTheDocument())
  })

  it('shows a clear "Confirmation refusée" badge on a declined order visible under "Toutes"', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'preparing' })
    renderDeliveries()
    fireEvent.click(await screen.findByText(/^Toutes/))
    await waitFor(() => expect(screen.getByText('Confirmation refusée')).toBeInTheDocument())
  })

  it('warns when a declined confirmation is combined with a still-active delivery status', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'shipped' })
    renderDeliveries()
    fireEvent.click(await screen.findByText(/^Toutes/))
    await waitFor(() => expect(screen.getByText(/livraison est toujours en cours/)).toBeInTheDocument())
  })

  it('does not warn when a declined confirmation is on an already-closed delivery status', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'cancelled' })
    renderDeliveries()
    fireEvent.click(await screen.findByText(/^Toutes/))
    await screen.findByText('Confirmation refusée')
    expect(screen.queryByText(/livraison est toujours en cours/)).not.toBeInTheDocument()
  })

  it('a normal active order (confirmation not declined) still appears in the "En cours" list', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'confirmed', deliveryStatus: 'preparing' })
    renderDeliveries()
    await screen.findByText(/Awa Diop/)
    expect(screen.queryByText('Confirmation refusée')).not.toBeInTheDocument()
  })

  it('a delivered order never shows the inconsistency warning even if confirmationStatus happens to say declined — a real completed sale is never treated as broken', async () => {
    await createOrder({ ...BASE_ORDER, confirmationStatus: 'declined', deliveryStatus: 'delivered' })
    renderDeliveries()
    fireEvent.click(await screen.findByText(/^Toutes/))
    await screen.findByText('Confirmation refusée')
    expect(screen.queryByText(/livraison est toujours en cours/)).not.toBeInTheDocument()
  })
})
