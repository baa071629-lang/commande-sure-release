import { useEffect, useRef, useState } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, Field, PasswordInput } from '../../components/ui'
import { useConfirmDialog } from '../../components/ConfirmDialog'
import { usePasswordPrompt } from '../../components/PasswordPromptDialog'
import { saveBase64File, saveTextFile } from '../../lib/fileExport'
import { parseBackupFile, findBackupIntegrityIssues } from '../../domain/backup'
import { encryptBackupText, decryptBackupText, isEncryptedBackupEnvelope, type EncryptedBackupEnvelope } from '../../domain/backupEncryption'
import { exportBackup, restoreBackup } from '../../db/backupRepo'
import { listOrders } from '../../db/ordersRepo'
import { formatMoney, toInputString } from '../../domain/money'
import { orderTotal, realizedProfit, collected } from '../../domain/profitability'
import { DELIVERY_STATUS_LABELS, orderSourceLabel } from '../../domain/labels'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'
import {
  listAutoBackups,
  readAutoBackupStatus,
  restoreFromLatestAutoBackup,
  runAutoBackupNow,
  setAutoBackupEnabled,
  type AutoBackupStatus,
} from '../../lib/autoBackup'

/** Below this much free space, warn the seller rather than let backups silently start failing. */
const LOW_STORAGE_THRESHOLD_BYTES = 20 * 1024 * 1024

function AutoBackupSection() {
  const settings = useSettings()
  const { confirm, dialog } = useConfirmDialog()
  const [status, setStatus] = useState<AutoBackupStatus | null>(null)
  const [generationCount, setGenerationCount] = useState(0)
  const [lowStorage, setLowStorage] = useState(false)
  const [busy, setBusy] = useState(false)

  async function refresh() {
    const [currentStatus, backups] = await Promise.all([readAutoBackupStatus(), listAutoBackups()])
    setStatus(currentStatus)
    setGenerationCount(backups.length)
    // Best-effort: the Storage API isn't guaranteed everywhere, so a missing/failing estimate never
    // blocks the rest of this screen — it just means no low-storage warning is shown.
    try {
      const estimate = await navigator.storage?.estimate()
      if (estimate?.quota !== undefined && estimate.usage !== undefined) {
        setLowStorage(estimate.quota - estimate.usage < LOW_STORAGE_THRESHOLD_BYTES)
      }
    } catch {
      // ignored — see comment above
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  async function handleToggle() {
    await setAutoBackupEnabled(!(status?.enabled ?? true))
    await refresh()
  }

  async function handleBackupNow() {
    setBusy(true)
    const result = await runAutoBackupNow(settings)
    await refresh()
    setBusy(false)
    toast(
      result === 'backed-up'
        ? { title: 'Sauvegarde automatique créée', variant: 'default' }
        : { title: 'Échec de la sauvegarde automatique', description: (await readAutoBackupStatus()).lastError ?? undefined, variant: 'error' },
    )
  }

  async function handleRestore() {
    if (generationCount === 0) {
      toast({ title: 'Aucune sauvegarde automatique disponible', variant: 'error' })
      return
    }
    const confirmed = await confirm({
      title: 'Restaurer la dernière sauvegarde automatique ?',
      description: 'Toutes les données actuelles de cet appareil seront remplacées par le contenu de cette sauvegarde locale. Cette action est définitive.',
      confirmLabel: 'Restaurer',
      destructive: true,
    })
    if (!confirmed) return
    setBusy(true)
    try {
      const restored = await restoreFromLatestAutoBackup()
      toast({
        title: 'Sauvegarde automatique restaurée',
        description: `Copie du ${new Date(restored.timestamp).toLocaleString('fr-FR')} utilisée.`,
        variant: 'default',
      })
    } catch (error) {
      toast({ title: 'Restauration impossible', description: error instanceof Error ? error.message : undefined, variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      {dialog}
      <h2 className="font-semibold text-slate-900 dark:text-white">Sauvegarde automatique locale</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Des copies de sécurité sont créées automatiquement sur cet appareil, dans un espace de stockage privé à l'application (non partagé
        avec d'autres apps, non synchronisé avec un compte en ligne). Elles protègent contre une erreur, une mauvaise manipulation ou un
        problème technique — <strong>pas contre la perte, le vol ou la casse du téléphone</strong>. Pour cela, utilisez la sauvegarde
        chiffrée ci-dessous et conservez le fichier ailleurs.
      </p>
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-600 dark:text-slate-300">Statut</span>
        <span className={status?.enabled ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'font-medium text-slate-500'}>
          {status?.enabled ? 'Activée' : 'Désactivée'}
        </span>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-600 dark:text-slate-300">Dernière sauvegarde réussie</span>
        <span className="font-medium text-slate-900 dark:text-white">
          {status?.lastSuccessAt ? new Date(status.lastSuccessAt).toLocaleString('fr-FR') : 'Jamais'}
        </span>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-slate-600 dark:text-slate-300">Destination</span>
        <span className="font-medium text-slate-900 dark:text-white">Stockage privé de l'app ({generationCount} copie{generationCount > 1 ? 's' : ''})</span>
      </div>
      {status?.lastError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-400">
          Dernière tentative échouée : {status.lastError}
        </p>
      )}
      {lowStorage && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          Espace de stockage faible sur cet appareil — les prochaines sauvegardes automatiques pourraient échouer. Libérez de l'espace dès
          que possible.
        </p>
      )}
      <div className="flex flex-col gap-2 pt-1">
        <Button variant="secondary" onClick={handleToggle} disabled={busy}>
          {status?.enabled ? 'Désactiver la sauvegarde automatique' : 'Activer la sauvegarde automatique'}
        </Button>
        <Button variant="secondary" onClick={handleBackupNow} disabled={busy}>
          Sauvegarder maintenant
        </Button>
        <Button variant="secondary" onClick={handleRestore} disabled={busy || generationCount === 0}>
          Restaurer la dernière sauvegarde automatique
        </Button>
      </div>
    </Card>
  )
}

const MIN_PASSWORD_LENGTH = 8

function passwordRequirementError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Au moins ${MIN_PASSWORD_LENGTH} caractères.`
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) return 'Mélangez au moins une lettre et un chiffre.'
  return null
}

export function BackupPage() {
  const settings = useSettings()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState<string | null>(null)
  const { confirm, dialog } = useConfirmDialog()
  const { promptPassword, dialog: passwordDialog } = usePasswordPrompt()

  // Issue 19 fix: confirmed real gap — this used to default to false, so a seller who didn't notice
  // the checkbox got an unencrypted export of sensitive business/customer data without ever
  // explicitly choosing that. Encrypted is now the default; plaintext remains available but requires
  // an explicit, clearly-warned opt-out (see the checkbox's label and the warning shown below it).
  const [encryptExport, setEncryptExport] = useState(true)
  const [exportPassword, setExportPassword] = useState('')
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('')

  async function handleExportJson() {
    const backup = await exportBackup(settings)
    const plainText = JSON.stringify(backup, null, 2)
    const filenameBase = `commande-sure-backup-${new Date().toISOString().slice(0, 10)}`

    if (encryptExport) {
      const requirementError = passwordRequirementError(exportPassword)
      if (requirementError) {
        toast({ title: 'Mot de passe trop faible', description: requirementError, variant: 'error' })
        return
      }
      if (exportPassword !== exportPasswordConfirm) {
        toast({ title: 'Les mots de passe ne correspondent pas', variant: 'error' })
        return
      }
      const envelope = await encryptBackupText(plainText, exportPassword)
      await saveTextFile(`${filenameBase}.json`, JSON.stringify(envelope), 'application/json')
      setStatus('Sauvegarde chiffrée enregistrée. Conservez le mot de passe : sans lui, ce fichier est définitivement illisible.')
      setExportPassword('')
      setExportPasswordConfirm('')
    } else {
      await saveTextFile(`${filenameBase}.json`, plainText, 'application/json')
      setStatus('Sauvegarde enregistrée.')
    }
  }

  async function handleImportJson(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const raw = JSON.parse(text)

      let plainData = raw
      if (isEncryptedBackupEnvelope(raw)) {
        const decrypted = await decryptWithRetry(raw)
        if (decrypted === null) return // user cancelled the password prompt
        plainData = JSON.parse(decrypted)
      }

      const data = parseBackupFile(plainData)
      if (!data) {
        setStatus("Fichier de sauvegarde invalide, corrompu, ou d'une version non reconnue.")
        return
      }

      const integrityIssues = findBackupIntegrityIssues(data)
      if (integrityIssues.length > 0) {
        setStatus(`Sauvegarde rejetée — incohérences détectées : ${integrityIssues.join(' ')} Vos données actuelles n'ont pas été modifiées.`)
        return
      }

      const confirmed = await confirm({
        title: 'Restaurer cette sauvegarde',
        description: 'Toutes les données actuelles de cet appareil seront remplacées par le contenu de ce fichier. Cette action est définitive.',
        confirmLabel: 'Continuer',
        destructive: true,
      })
      if (!confirmed) return

      // The user explicitly chooses whether to keep a copy of their current data, and whether that
      // copy itself gets encrypted — never created automatically, and never unencrypted by default,
      // since that would silently write sensitive commercial data to an unprotected file.
      const wantsSafetyBackup = await confirm({
        title: 'Sauvegarder vos données actuelles avant de continuer ?',
        description: 'Recommandé par précaution, au cas où ce fichier ne serait pas celui que vous pensiez restaurer.',
        confirmLabel: 'Créer une sauvegarde de sécurité',
        cancelLabel: 'Continuer sans sauvegarde',
      })
      if (wantsSafetyBackup) {
        const wantsEncryptedSafety = await confirm({
          title: 'Chiffrer cette sauvegarde de sécurité ?',
          description: 'Recommandé : vos données contiennent des informations commerciales sensibles (clients, commandes, paiements).',
          confirmLabel: 'Chiffrer avec un mot de passe',
          cancelLabel: 'Non, fichier non chiffré',
        })
        const safetyBackup = await exportBackup(settings)
        const safetyFilenameBase = `commande-sure-avant-restauration-${new Date().toISOString().slice(0, 10)}`
        if (wantsEncryptedSafety) {
          const password = await promptPassword({
            title: 'Mot de passe de la sauvegarde de sécurité',
            description: `Au moins ${MIN_PASSWORD_LENGTH} caractères, avec au moins une lettre et un chiffre.`,
            confirmLabel: 'Chiffrer et continuer',
          })
          if (password === null) return // user backed out entirely rather than leave data unprotected
          const requirementError = passwordRequirementError(password)
          if (requirementError) {
            toast({ title: 'Mot de passe trop faible', description: requirementError, variant: 'error' })
            return
          }
          const envelope = await encryptBackupText(JSON.stringify(safetyBackup, null, 2), password)
          await saveTextFile(`${safetyFilenameBase}.json`, JSON.stringify(envelope), 'application/json')
        } else {
          await saveTextFile(`${safetyFilenameBase}.json`, JSON.stringify(safetyBackup, null, 2), 'application/json')
        }
      }

      // Isolate the actual restore so its error is not reported as a file-reading error.
      try {
        await restoreBackup(data)
        setStatus('Sauvegarde restaurée avec succès.')
      } catch (error) {
        setStatus(
          `Restauration impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}. Vos données n'ont pas été modifiées.`,
        )
      }
    } catch (error) {
      setStatus(
        `Impossible de lire ce fichier ou de préparer la restauration : ${error instanceof Error ? error.message : 'fichier invalide'}.`,
      )
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  /** Keeps asking for the password until it works or the user cancels. Returns null on cancel. */
  async function decryptWithRetry(envelope: EncryptedBackupEnvelope): Promise<string | null> {
    let description = 'Ce fichier est chiffré. Entrez le mot de passe utilisé lors de son export.'
    for (;;) {
      const password = await promptPassword({ title: 'Sauvegarde chiffrée', description, confirmLabel: 'Déchiffrer' })
      if (password === null) return null
      try {
        return await decryptBackupText(envelope, password)
      } catch (error) {
        description = error instanceof Error ? error.message : 'Mot de passe incorrect.'
      }
    }
  }

  async function handleExportCsv() {
    const Papa = (await import('papaparse')).default
    const orders = await listOrders()
    const rows = orders.map((order) => ({
      numero: order.orderNumber,
      date: new Date(order.createdAt).toLocaleDateString('fr-FR'),
      client: order.customerSnapshot.name,
      telephone: order.customerSnapshot.phone,
      ville: order.customerSnapshot.city,
      source: orderSourceLabel(order.source),
      statut_livraison: DELIVERY_STATUS_LABELS[order.deliveryStatus],
      statut_paiement: order.paymentStatus,
      devise: order.currencyCode,
      // Plain decimal numbers (not "10 000 FCFA") so a spreadsheet can sum the columns — the
      // separate `devise` column already disambiguates currency per row.
      total: toInputString(orderTotal(order), order.currencyCode),
      encaisse: toInputString(collected(order), order.currencyCode),
      profit_reel: toInputString(realizedProfit(order), order.currencyCode),
    }))
    const csv = Papa.unparse(rows)
    await saveTextFile(`commande-sure-commandes-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8')
    setStatus('Export CSV enregistré.')
  }

  async function handleExportPdf() {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
    const orders = await listOrders()
    const doc = new jsPDF()
    doc.setFontSize(14)
    doc.text(settings.businessName || 'Commande Sûre', 14, 16)
    doc.setFontSize(10)
    doc.text(`Rapport généré le ${new Date().toLocaleDateString('fr-FR')}`, 14, 22)

    autoTable(doc, {
      startY: 28,
      head: [['#', 'Date', 'Client', 'Statut', 'Total', 'Encaissé', 'Profit réel']],
      body: orders.map((order) => [
        order.orderNumber,
        new Date(order.createdAt).toLocaleDateString('fr-FR'),
        order.customerSnapshot.name,
        DELIVERY_STATUS_LABELS[order.deliveryStatus],
        formatMoney(orderTotal(order), order.currencyCode),
        formatMoney(collected(order), order.currencyCode),
        formatMoney(realizedProfit(order), order.currencyCode),
      ]),
      styles: { fontSize: 8 },
    })

    const dataUri = doc.output('datauristring')
    const base64 = dataUri.slice(dataUri.indexOf(',') + 1)
    await saveBase64File(`commande-sure-rapport-${new Date().toISOString().slice(0, 10)}.pdf`, base64, 'application/pdf')
    setStatus('Rapport PDF enregistré.')
  }

  return (
    <div className="pb-6">
      {dialog}
      {passwordDialog}
      <PageHeader title="Sauvegarde & export" back />
      <div className="flex flex-col gap-4 p-4">
        <AutoBackupSection />

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Sauvegarde complète</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ce fichier contient toutes vos données (commandes, paiements, clients, produits, réglages). Conservez-le en lieu sûr : si cet
            appareil est perdu, cassé ou réinitialisé sans sauvegarde récente, les données locales sont définitivement perdues.
          </p>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={encryptExport}
              onChange={(event) => setEncryptExport(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Chiffrer cette sauvegarde avec un mot de passe
          </label>

          {encryptExport ? (
            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-200 p-3 dark:border-slate-700">
              <Field label="Mot de passe">
                <PasswordInput value={exportPassword} onChange={(event) => setExportPassword(event.target.value)} />
              </Field>
              <Field label="Confirmer le mot de passe">
                <PasswordInput value={exportPasswordConfirm} onChange={(event) => setExportPasswordConfirm(event.target.value)} />
              </Field>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Au moins {MIN_PASSWORD_LENGTH} caractères, avec au moins une lettre et un chiffre.
              </p>
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Si vous oubliez ce mot de passe, cette sauvegarde sera définitivement impossible à récupérer — il n'y a aucun moyen de le
                réinitialiser.
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-400">
              Ce fichier contiendra toutes vos données (clients, commandes, paiements...) en clair, lisibles par quiconque y accède.
              Préférez le chiffrement ci-dessus, surtout si vous comptez l'envoyer ou le stocker ailleurs que sur cet appareil.
            </p>
          )}

          <Button onClick={handleExportJson}>Enregistrer une sauvegarde</Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            Restaurer une sauvegarde
          </Button>
          <input ref={fileInputRef} type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Export CSV</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Exportez vos commandes vers un tableur (Excel, Google Sheets).</p>
          <Button variant="secondary" onClick={handleExportCsv}>
            Exporter les commandes en CSV
          </Button>
        </Card>

        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Rapport PDF</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">Générez un rapport imprimable de toutes vos commandes.</p>
          <Button variant="secondary" onClick={handleExportPdf}>
            Générer le rapport PDF
          </Button>
        </Card>

        {status && <p className="text-center text-sm text-slate-500 dark:text-slate-400">{status}</p>}
      </div>
    </div>
  )
}
