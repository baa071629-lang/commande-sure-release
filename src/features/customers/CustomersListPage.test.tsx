import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CustomersListPage } from './CustomersListPage'
import { db } from '../../db/schema'
import { createCustomer } from '../../db/customersRepo'
import type { NewCustomer } from '../../db/customersRepo'

afterEach(async () => {
  cleanup()
  await db.customers.clear()
})

function makeCustomer(overrides: Partial<NewCustomer> = {}): NewCustomer {
  return {
    name: 'Awa Diop',
    phone: '771234567',
    secondPhone: '',
    countryCode: 'SN',
    city: 'Dakar',
    neighborhood: '',
    address: '',
    landmark: '',
    notes: '',
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <CustomersListPage />
    </MemoryRouter>,
  )
}

describe('CustomersListPage — search (issue: used to re-query IndexedDB on every keystroke, confirmed real performance gap fixed)', () => {
  it('filters the already-loaded list in memory by name, without a visible async flash', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop', phone: '771234567' }))
    await createCustomer(makeCustomer({ name: 'Moussa Fall', phone: '781234567' }))
    renderPage()
    await screen.findByText('Awa Diop')
    expect(screen.getByText('Moussa Fall')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: 'Moussa' } })
    expect(screen.getByText('Moussa Fall')).toBeInTheDocument()
    expect(screen.queryByText('Awa Diop')).not.toBeInTheDocument()
  })

  it('also matches by phone number', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop', phone: '771234567' }))
    await createCustomer(makeCustomer({ name: 'Moussa Fall', phone: '781234567' }))
    renderPage()
    await screen.findByText('Awa Diop')

    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: '78123' } })
    expect(screen.getByText('Moussa Fall')).toBeInTheDocument()
    expect(screen.queryByText('Awa Diop')).not.toBeInTheDocument()
  })

  it('shows a search-specific empty state (not the generic "no customers at all" one) when a query matches nothing', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop' }))
    renderPage()
    await screen.findByText('Awa Diop')

    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: 'Zzz introuvable' } })
    expect(screen.getByText('Aucun résultat')).toBeInTheDocument()
    expect(screen.getByText(/Zzz introuvable/)).toBeInTheDocument()
    expect(screen.queryByText('Aucun client')).not.toBeInTheDocument()
  })

  it('shows the generic empty state when there are genuinely no customers', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('Aucun client')).toBeInTheDocument())
  })

  it('does not call the database again while typing — the list loads once and is filtered client-side', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop' }))
    renderPage()
    await screen.findByText('Awa Diop')

    const toArraySpy = vi.spyOn(db.customers, 'toArray')
    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: 'A' } })
    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: 'Aw' } })
    fireEvent.change(screen.getByPlaceholderText('Rechercher un client...'), { target: { value: 'Awa' } })
    expect(toArraySpy).not.toHaveBeenCalled()
    toArraySpy.mockRestore()
  })
})
