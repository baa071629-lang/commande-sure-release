import { afterEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { PinEntry } from './PinEntry'
import { db } from '../../db/schema'
import { generateSalt, hashPin, DEFAULT_PIN_ITERATIONS } from '../../domain/pin'
import type { Settings } from '../../domain/types'

afterEach(async () => {
  cleanup()
  await db.settings.clear()
})

async function makeSettingsWithPin(pin: string, overrides: Partial<Settings> = {}): Promise<Settings> {
  const salt = generateSalt()
  const hash = await hashPin(pin, salt)
  const settings: Settings = {
    id: 1,
    businessName: 'Boutique Test',
    countryCode: 'SN',
    currencyCode: 'XOF',
    pinHash: hash,
    pinSalt: salt,
    pinKdfIterations: DEFAULT_PIN_ITERATIONS,
    pinFailedAttempts: 0,
    pinLockedUntil: null,
    orderSources: ['WhatsApp'],
    paymentMethods: ['Espèces'],
    deliveryCouriers: [],
    whatsappCountryCode: '221',
    theme: 'system',
    uiMode: 'simple',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
  await db.settings.put(settings)
  return settings
}

function enterPin(digits: string) {
  for (const digit of digits) {
    fireEvent.click(screen.getByText(digit))
  }
}

describe('PinEntry — persisted lockout survives an app restart', () => {
  it('accepts the correct PIN', async () => {
    const settings = await makeSettingsWithPin('1234')
    render(<PinEntry settings={settings} />)
    enterPin('1234')
    await waitFor(() => expect(screen.queryByText(/Code incorrect/)).not.toBeInTheDocument())
  })

  it('locks out after 5 failed attempts, persisting the lockout to settings (not just React state)', async () => {
    const settings = await makeSettingsWithPin('1234')
    render(<PinEntry settings={settings} />)

    for (let i = 1; i <= 5; i++) {
      enterPin('0000')
      if (i < 5) {
        await screen.findByText(new RegExp(`Code incorrect \\(${i}/5`))
      } else {
        await screen.findByText(/Trop de tentatives/)
      }
    }

    const persisted = await db.settings.get(1)
    expect(persisted?.pinFailedAttempts).toBe(5)
    expect(persisted?.pinLockedUntil).not.toBeNull()
    expect(persisted!.pinLockedUntil!).toBeGreaterThan(Date.now())
  })

  it('a fresh mount (simulating an app restart) with the persisted lockout still shows the lockout immediately, instead of resetting it', async () => {
    const lockedUntil = Date.now() + 30_000
    const settings = await makeSettingsWithPin('1234', { pinFailedAttempts: 5, pinLockedUntil: lockedUntil })

    // Simulates PinGate re-reading settings from the database after the process restarts, and
    // mounting a brand-new PinEntry component instance — not reusing any in-memory state at all.
    render(<PinEntry settings={settings} />)

    expect(screen.getByText(/Trop de tentatives/)).toBeInTheDocument()
    // Entering the correct PIN must still be blocked while locked.
    enterPin('1234')
    await waitFor(() => expect(screen.getByText(/Trop de tentatives/)).toBeInTheDocument())
  })

  it('a fresh mount after the lockout window already elapsed is usable again', async () => {
    const settings = await makeSettingsWithPin('1234', { pinFailedAttempts: 5, pinLockedUntil: Date.now() - 1000 })
    render(<PinEntry settings={settings} />)
    expect(screen.queryByText(/Trop de tentatives/)).not.toBeInTheDocument()
    enterPin('1234')
    await waitFor(() => expect(screen.queryByText(/Code incorrect/)).not.toBeInTheDocument())
  })

  it('confirmed real gap fixed: a WRONG pin after the lockout window already elapsed shows attempt 1/5, not an immediate re-lockout from the stale counter', async () => {
    const settings = await makeSettingsWithPin('1234', { pinFailedAttempts: 5, pinLockedUntil: Date.now() - 1000 })
    render(<PinEntry settings={settings} />)
    expect(screen.queryByText(/Trop de tentatives/)).not.toBeInTheDocument()

    enterPin('0000')
    await screen.findByText(/Code incorrect \(1\/5/)
    expect(screen.queryByText(/Trop de tentatives/)).not.toBeInTheDocument()

    await waitFor(async () => {
      const persisted = await db.settings.get(1)
      expect(persisted?.pinFailedAttempts).toBe(1)
      expect(persisted?.pinLockedUntil).toBeNull()
    })
  })
})
