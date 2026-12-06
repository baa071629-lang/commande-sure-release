import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Undo2 } from 'lucide-react'
import { Amount, Button, Field, Input, Select } from '../../components/ui'
import { addTransaction } from '../../db/ordersRepo'
import { formatMoney, parseAmount, toInputString } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { collected } from '../../domain/profitability'
import { REFUND_TRANSACTION_TYPES } from '../../domain/types'
import type { Order } from '../../domain/types'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'

/**
 * A refund is a distinct operation from voiding a mistaken payment (see `TransactionPanel`'s
 * "Annuler"): money that was genuinely received is genuinely given back, recorded as its own
 * outgoing transaction (`partial_refund`/`full_refund`) linked to this order — never by erasing or
 * editing the original payment. All the caps (never more than what's actually collectible once
 * prior refunds are accounted for) are enforced by `validateTransaction`/`addTransaction`, the same
 * domain rules every other transaction goes through — this component only presents them clearly.
 */
export function RefundSheet({ order, onClose }: { order: Order; onClose: () => void }) {
  const settings = useSettings()
  const maxRefundable = collected(order)
  const [amount, setAmount] = useState(() => toInputString(maxRefundable, order.currencyCode))
  const [method, setMethod] = useState(settings.paymentMethods[0] ?? '')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const previousRefunds = order.transactions.filter((t) => REFUND_TRANSACTION_TYPES.includes(t.type) && t.voidedAt == null)

  async function handleConfirm() {
    if (saving) return // double-tap guard — addTransaction is also atomic at the DB layer now
    setSaving(true)
    try {
      const syntaxError = validateAmountInput(amount, order.currencyCode, 'positive')
      if (syntaxError) {
        toast({ title: 'Montant invalide', description: syntaxError, variant: 'error' })
        return
      }
      const parsed = parseAmount(amount, order.currencyCode)
      if (parsed > maxRefundable) {
        toast({
          title: 'Remboursement impossible',
          description: `Le maximum remboursable est ${formatMoney(maxRefundable, order.currencyCode)}.`,
          variant: 'error',
        })
        return
      }
      const type = parsed === maxRefundable ? 'full_refund' : 'partial_refund'
      await addTransaction(order.id, { type, amount: parsed, date: Date.now(), method, reference: '', reason: reason.trim() })
      toast({ title: 'Remboursement enregistré', description: formatMoney(parsed, order.currencyCode), variant: 'default' })
      onClose()
    } catch (error) {
      toast({ title: 'Remboursement impossible', description: error instanceof Error ? error.message : undefined, variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-slate-950/40" />
        <Dialog.Content className="sheet-content fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col gap-4 rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl dark:bg-slate-900 sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
          <div className="mx-auto -mt-1 h-1.5 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" />
          <div>
            <Dialog.Title className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
              <Undo2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Rembourser le client
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              L'argent reçu pour cette commande est rendu au client. Différent d'annuler un paiement saisi par erreur.
            </Dialog.Description>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Maximum remboursable</span>
            <Amount amount={maxRefundable} currencyCode={order.currencyCode} size="md" />
          </div>

          {maxRefundable <= 0 ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              Rien à rembourser : aucun montant n'est actuellement encaissé sur cette commande.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <Field label={`Montant à rembourser (${order.currencyCode})`}>
                <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
              </Field>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAmount(toInputString(maxRefundable, order.currencyCode))}
                  className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 active:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                >
                  Remboursement total
                </button>
              </div>
              <Field label="Méthode de remboursement">
                <Select value={method} onChange={(event) => setMethod(event.target.value)}>
                  {settings.paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Motif (optionnel)">
                <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex: produit renvoyé, erreur de commande..." />
              </Field>
            </div>
          )}

          {previousRefunds.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Remboursements précédents</p>
              {previousRefunds.map((t) => (
                <div key={t.id} className="flex items-center justify-between text-sm">
                  <span className="text-slate-500 dark:text-slate-400">
                    {new Date(t.date).toLocaleDateString('fr-FR')}
                    {t.reason && ` · ${t.reason}`}
                  </span>
                  <span className="font-medium text-red-600 dark:text-red-400">-{formatMoney(t.amount, order.currencyCode)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
              Annuler
            </Button>
            <Button type="button" variant="danger" className="flex-1" onClick={handleConfirm} disabled={saving || maxRefundable <= 0}>
              Confirmer le remboursement
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
