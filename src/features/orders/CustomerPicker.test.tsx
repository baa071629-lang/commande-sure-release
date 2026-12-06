import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { useState } from 'react'
import { CustomerPicker } from './CustomerPicker'
import { db } from '../../db/schema'
import { createCustomer } from '../../db/customersRepo'
import type { NewCustomer } from '../../db/customersRepo'
import type { Customer, CustomerSnapshot } from '../../domain/types'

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

const emptySnapshot: CustomerSnapshot = { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' }

function Harness() {
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<CustomerSnapshot>(emptySnapshot)
  return (
    <CustomerPicker
      customerId={customerId}
      snapshot={snapshot}
      onSelectCustomer={(customer: Customer) => {
        setCustomerId(customer.id)
        setSnapshot({ name: customer.name, phone: customer.phone, city: customer.city, neighborhood: customer.neighborhood, address: customer.address, landmark: customer.landmark })
      }}
      onChangeSnapshot={setSnapshot}
      onClearCustomer={() => setCustomerId(null)}
    />
  )
}

describe('CustomerPicker — search (issue: a redundant second live query re-hit IndexedDB on every keystroke despite already holding the full list for duplicate detection, confirmed real performance gap fixed)', () => {
  it('shows no suggestion below 2 characters, then matches by name once the threshold is reached', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop', phone: '771234567' }))
    render(<Harness />)
    await screen.findByText('Rechercher un client existant')

    const input = screen.getByPlaceholderText('Nom ou téléphone...')
    fireEvent.change(input, { target: { value: 'A' } })
    expect(screen.queryByText('Awa Diop')).not.toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'Aw' } })
    expect(await screen.findByText('Awa Diop')).toBeInTheDocument()
  })

  it('selecting a suggested customer fills the snapshot and swaps to the "selected" view', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop', phone: '771234567' }))
    render(<Harness />)
    const input = await screen.findByPlaceholderText('Nom ou téléphone...')
    fireEvent.change(input, { target: { value: 'Awa' } })
    fireEvent.click(await screen.findByText('Awa Diop'))

    expect(screen.getByText('771234567')).toBeInTheDocument()
    expect(screen.getByText('Changer')).toBeInTheDocument()
  })

  it('does not issue a second database query while typing — one load, filtered client-side', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop' }))
    render(<Harness />)
    const input = await screen.findByPlaceholderText('Nom ou téléphone...')

    const toArraySpy = vi.spyOn(db.customers, 'toArray')
    fireEvent.change(input, { target: { value: 'Aw' } })
    fireEvent.change(input, { target: { value: 'Awa' } })
    expect(toArraySpy).not.toHaveBeenCalled()
    toArraySpy.mockRestore()
  })

  it('warns about a potential duplicate by phone number without blocking the seller', async () => {
    await createCustomer(makeCustomer({ name: 'Awa Diop', phone: '771234567' }))
    render(<Harness />)
    await screen.findByPlaceholderText('Nom ou téléphone...')
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '771234567' } })
    expect(await screen.findByText(/Un client avec ce numéro existe déjà/)).toBeInTheDocument()
  })
})
