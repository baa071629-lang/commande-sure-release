import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CustomerFormPage } from './CustomerFormPage'
import { db } from '../../db/schema'
import { createCustomer } from '../../db/customersRepo'

afterEach(async () => {
  await db.customers.clear()
})

function renderForm() {
  return render(
    <MemoryRouter initialEntries={['/clients/nouveau']}>
      <Routes>
        <Route path="/clients/nouveau" element={<CustomerFormPage />} />
        <Route path="/clients/:id" element={<div>Fiche client</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('CustomerFormPage — duplicate detection', () => {
  it('warns when the typed phone number already belongs to another customer, without blocking input', async () => {
    await createCustomer({
      name: 'Awa Diop',
      phone: '771234567',
      secondPhone: '',
      countryCode: null,
      city: '',
      neighborhood: '',
      address: '',
      landmark: '',
      notes: '',
    })

    renderForm()
    expect(screen.queryByText(/existe déjà/)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '77 123 45 67' } })
    await waitFor(() => expect(screen.getByText(/existe déjà/)).toBeInTheDocument())
    expect(screen.getByText('Awa Diop')).toBeInTheDocument()
  })

  it('shows no warning for a phone number that is not already used', async () => {
    await createCustomer({
      name: 'Awa Diop',
      phone: '771234567',
      secondPhone: '',
      countryCode: null,
      city: '',
      neighborhood: '',
      address: '',
      landmark: '',
      notes: '',
    })

    renderForm()
    fireEvent.change(screen.getByLabelText('Téléphone'), { target: { value: '709999999' } })
    expect(screen.queryByText(/existe déjà/)).not.toBeInTheDocument()
  })
})
