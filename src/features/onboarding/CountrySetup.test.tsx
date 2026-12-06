import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { CountrySetup } from './CountrySetup'
import { db } from '../../db/schema'
import { getSettings } from '../../db/settingsRepo'

describe('CountrySetup', () => {
  it('selecting a country configures currency, phone code, and suggested payment methods automatically — never asking the currency directly', async () => {
    await getSettings() // seed the default settings row, as App.tsx does on startup
    render(<CountrySetup />)

    fireEvent.click(screen.getByText('Sénégal'))

    await waitFor(async () => {
      const settings = await db.settings.get(1)
      expect(settings?.countryCode).toBe('SN')
    })

    const settings = await db.settings.get(1)
    expect(settings?.currencyCode).toBe('XOF')
    expect(settings?.whatsappCountryCode).toBe('221')
    expect(settings?.paymentMethods).toContain('Wave')
  })

  it('selecting a CEMAC country never ends up with the UEMOA currency (XOF vs XAF must never be mixed up)', async () => {
    await getSettings()
    render(<CountrySetup />)

    fireEvent.click(screen.getByText('Cameroun'))

    await waitFor(async () => {
      const settings = await db.settings.get(1)
      expect(settings?.countryCode).toBe('CM')
    })

    const settings = await db.settings.get(1)
    expect(settings?.currencyCode).toBe('XAF')
    expect(settings?.currencyCode).not.toBe('XOF')
  })

  it('lets the user filter the list by typing a country name', () => {
    render(<CountrySetup />)
    fireEvent.change(screen.getByPlaceholderText('Rechercher un pays...'), { target: { value: 'Maroc' } })
    expect(screen.getByText('Maroc')).toBeInTheDocument()
    expect(screen.queryByText('Sénégal')).not.toBeInTheDocument()
  })
})
