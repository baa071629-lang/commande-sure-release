import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { BackupPage } from './BackupPage'
import { Toaster } from '../../components/Toaster'
import { useToastStore } from '../../store/toastStore'
import { db } from '../../db/schema'
import { isEncryptedBackupEnvelope } from '../../domain/backupEncryption'
import { createOrder } from '../../db/ordersRepo'

function renderPage() {
  return render(
    <MemoryRouter>
      <Toaster />
      <BackupPage />
    </MemoryRouter>,
  )
}

const savedFiles: Array<{ filename: string; content: string }> = []

vi.mock('../../lib/fileExport', () => ({
  saveTextFile: vi.fn(async (filename: string, content: string) => {
    savedFiles.push({ filename, content })
  }),
  saveBase64File: vi.fn(async (filename: string, content: string) => {
    savedFiles.push({ filename, content })
  }),
}))

function makeBackupFile(): File {
  const backup = {
    version: 3,
    exportedAt: Date.now(),
    settings: {
      id: 1,
      businessName: '',
      countryCode: null,
      currencyCode: 'XOF',
      pinHash: null,
      pinSalt: null,
      pinKdfIterations: null,
      pinFailedAttempts: 0,
      pinLockedUntil: null,
      orderSources: ['WhatsApp'],
      paymentMethods: ['Espèces'],
      deliveryCouriers: [],
      whatsappCountryCode: '',
      theme: 'system',
      uiMode: 'simple',
      createdAt: 0,
      updatedAt: 0,
    },
    customers: [],
    products: [],
    orders: [],
    counters: [],
    expenses: [],
    deliveryZonePricing: [],
    orderStatusHistory: [],
  }
  return new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' })
}

async function uploadBackupFile() {
  const input = document.querySelector('input[type=file]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [makeBackupFile()] } })
}

async function clearAutoBackupFiles() {
  try {
    const result = await Filesystem.readdir({ path: 'auto-backups', directory: Directory.Data })
    for (const file of result.files) {
      await Filesystem.deleteFile({ path: `auto-backups/${file.name}`, directory: Directory.Data }).catch(() => {})
    }
  } catch {
    // no directory yet — nothing to clear
  }
  await Filesystem.deleteFile({ path: 'auto-backup-status.json', directory: Directory.Data }).catch(() => {})
}

afterEach(async () => {
  cleanup()
  useToastStore.setState({ toasts: [] })
  savedFiles.length = 0
  await db.customers.clear()
  await db.orders.clear()
  await clearAutoBackupFiles()
  vi.restoreAllMocks()
})

describe('BackupPage — restore no longer silently writes an unencrypted safety copy', () => {
  it('skips creating a safety backup entirely when the user declines it', async () => {
    renderPage()
    await uploadBackupFile()

    // 1st dialog: confirm the restore itself.
    await screen.findByText('Restaurer cette sauvegarde')
    fireEvent.click(screen.getByText('Continuer'))

    // 2nd dialog: decline the safety backup.
    await screen.findByText('Sauvegarder vos données actuelles avant de continuer ?')
    fireEvent.click(screen.getByText('Continuer sans sauvegarde'))

    await waitFor(() => expect(screen.getByText('Sauvegarde restaurée avec succès.')).toBeInTheDocument())
    expect(savedFiles).toHaveLength(0) // no safety file was ever written
  })

  it('writes the safety backup unencrypted only after the user explicitly says so — not automatically', async () => {
    renderPage()
    await uploadBackupFile()

    fireEvent.click(await screen.findByText('Continuer'))
    fireEvent.click(await screen.findByText('Créer une sauvegarde de sécurité'))

    // 3rd dialog: explicitly decline encryption for the safety copy.
    await screen.findByText('Chiffrer cette sauvegarde de sécurité ?')
    fireEvent.click(screen.getByText('Non, fichier non chiffré'))

    await waitFor(() => expect(savedFiles).toHaveLength(1))
    const parsed = JSON.parse(savedFiles[0].content)
    expect(isEncryptedBackupEnvelope(parsed)).toBe(false) // plain JSON, but only because the user chose that explicitly
    expect(parsed.version).toBe(3)
  })

  it('encrypts the safety backup when the user chooses to, instead of ever writing sensitive data in clear text by default', async () => {
    renderPage()
    await uploadBackupFile()

    fireEvent.click(await screen.findByText('Continuer'))
    fireEvent.click(await screen.findByText('Créer une sauvegarde de sécurité'))
    fireEvent.click(await screen.findByText('Chiffrer avec un mot de passe'))

    await screen.findByText('Mot de passe de la sauvegarde de sécurité')
    // The manual-export card's own "Mot de passe" field (now shown by default — issue 19) also
    // matches this label; the dialog renders into a portal appended AFTER it in the DOM, so its
    // field is the last match.
    fireEvent.change(screen.getAllByLabelText('Mot de passe').at(-1)!, { target: { value: 'motdepasse123' } })
    fireEvent.click(screen.getByText('Chiffrer et continuer'))

    await waitFor(() => expect(savedFiles).toHaveLength(1))
    const parsed = JSON.parse(savedFiles[0].content)
    expect(isEncryptedBackupEnvelope(parsed)).toBe(true)
  })
})

describe('BackupPage — automatic local backup section', () => {
  it('shows "Jamais" and a disabled restore button when no automatic backup exists yet', async () => {
    renderPage()
    await screen.findByText('Jamais')
    const restoreButton = screen.getByText('Restaurer la dernière sauvegarde automatique').closest('button')
    expect(restoreButton).toBeDisabled()
  })

  it('"Sauvegarder maintenant" creates a backup and updates the displayed status', async () => {
    await createOrder({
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
    })
    renderPage()
    fireEvent.click(await screen.findByText('Sauvegarder maintenant'))
    await screen.findByText('Sauvegarde automatique créée')
    await waitFor(() => expect(screen.queryByText('Jamais')).not.toBeInTheDocument())
    const restoreButton = screen.getByText('Restaurer la dernière sauvegarde automatique').closest('button')
    expect(restoreButton).not.toBeDisabled()
  })

  it('"Désactiver"/"Activer" toggles the automatic backup status shown', async () => {
    renderPage()
    await screen.findByText('Activée')
    fireEvent.click(screen.getByText('Désactiver la sauvegarde automatique'))
    await screen.findByText('Désactivée')
    fireEvent.click(screen.getByText('Activer la sauvegarde automatique'))
    await screen.findByText('Activée')
  })

  it('restoring the latest automatic backup asks for confirmation and then replaces local data', async () => {
    await createOrder({
      customerId: null,
      customerSnapshot: { name: 'Client original', phone: '', city: '', neighborhood: '', address: '', landmark: '' },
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
    })
    renderPage()
    fireEvent.click(await screen.findByText('Sauvegarder maintenant'))
    await screen.findByText('Sauvegarde automatique créée')

    await db.orders.clear() // simulate data loss since the backup was taken

    fireEvent.click(screen.getByText('Restaurer la dernière sauvegarde automatique'))
    await screen.findByText('Restaurer la dernière sauvegarde automatique ?')
    fireEvent.click(screen.getByText('Restaurer'))

    await screen.findByText('Sauvegarde automatique restaurée')
    expect(await db.orders.count()).toBe(1)
  })
})

describe('Issue 19 — manual export encryption is ON by default (confirmed real bug fixed: used to default to unencrypted)', () => {
  it('the "Chiffrer" checkbox is already checked on a fresh render, with password fields visible', async () => {
    renderPage()
    const checkbox = (await screen.findByText('Chiffrer cette sauvegarde avec un mot de passe')).closest('label')!.querySelector('input')!
    expect(checkbox).toBeChecked()
    expect(screen.getAllByLabelText('Mot de passe').length).toBeGreaterThan(0)
  })

  it('exports an ENCRYPTED file without the user touching the checkbox, once a valid password is entered', async () => {
    renderPage()
    fireEvent.change(screen.getAllByLabelText('Mot de passe')[0], { target: { value: 'motdepasse123' } })
    fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), { target: { value: 'motdepasse123' } })
    fireEvent.click(screen.getByText('Enregistrer une sauvegarde'))

    await waitFor(() => expect(savedFiles).toHaveLength(1))
    const parsed = JSON.parse(savedFiles[0].content)
    expect(isEncryptedBackupEnvelope(parsed)).toBe(true)
  })

  it('shows a clear warning instead of silently exporting when the user explicitly unchecks encryption', async () => {
    renderPage()
    const checkbox = (await screen.findByText('Chiffrer cette sauvegarde avec un mot de passe')).closest('label')!.querySelector('input')!
    fireEvent.click(checkbox)
    expect(checkbox).not.toBeChecked()
    expect(screen.getByText(/en clair, lisibles par quiconque y accède/)).toBeInTheDocument()

    fireEvent.click(screen.getByText('Enregistrer une sauvegarde'))
    await waitFor(() => expect(savedFiles).toHaveLength(1))
    const parsed = JSON.parse(savedFiles[0].content)
    expect(isEncryptedBackupEnvelope(parsed)).toBe(false) // plaintext, but only via an explicit, warned opt-out
  })
})
