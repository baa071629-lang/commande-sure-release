import { useEffect, useRef, useState } from 'react'
import { Button, Card, Field, Input, Select } from '../../components/ui'
import { addTransaction, voidTransaction } from '../../db/ordersRepo'
import { formatMoney, parseAmount, toInputString } from '../../domain/money'
import type { MinorUnits } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { isClosedForProjection, outstandingAmount } from '../../domain/profitability'
import { TRANSACTION_TYPE_LABELS, validateTransaction } from '../../domain/transactions'
import { REFUND_TRANSACTION_TYPES } from '../../domain/types'
import type { Order, TransactionType } from '../../domain/types'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'

const TRANSACTION_TYPES = Object.keys(TRANSACTION_TYPE_LABELS) as TransactionType[]

export function TransactionPanel({ order, settleSignal }: { order: Order; settleSignal?: { nonce: number; amount: MinorUnits } | null }) {
  const settings = useSettings()
  const [adding, setAdding] = useState(false)
  const [type, setType] = useState<TransactionType>('advance')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState(settings.paymentMethods[0] ?? '')
  const [reference, setReference] = useState('')
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [saving, setSaving] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const settleNonce = settleSignal?.nonce ?? 0

  // "Encaisser le solde" (fiche commande) : pré-remplit un paiement intégral du reste dû et
  // ouvre le formulaire — l'enregistrement repasse par les mêmes contrôles + le choix du moyen
  // de paiement, jamais en un clic aveugle.

  // `useSettings()` returns a synchronous fallback until useLiveQuery resolves: without this
  // re-sync the form could keep a payment method that no longer exists in Settings.
  useEffect(() => {
    if (settings.paymentMethods.length > 0 && !settings.paymentMethods.includes(method)) {
      setMethod(settings.paymentMethods[0])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.paymentMethods])

  useEffect(() => {
    if (!settleSignal || settleSignal.amount <= 0) return
    setType('full_payment')
    setAmount(toInputString(settleSignal.amount, order.currencyCode))
    setAdding(true)
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settleNonce])

  // Refunds are recorded through the dedicated "Rembourser le client" action (see RefundSheet),
  // never through this generic form — a refund needs its own max-refundable cap, previous-refunds
  // list, and confirmation, not a type dropdown easy to pick by mistake next to "Avance"/"Paiement".
  const availableTypes = TRANSACTION_TYPES.filter((t) => !REFUND_TRANSACTION_TYPES.includes(t))
  const effectiveType: TransactionType = availableTypes.includes(type) ? type : availableTypes[0]
  // A closed order cannot receive a new payment — only a refund makes sense after a failed sale,
  // and that lives in the dedicated action above, so there is nothing left for this form to add.
  const orderIsClosed = isClosedForProjection(order)

  async function handleAdd() {
    if (saving) return // double-tap guard: two taps with the same props would record two transactions
    setSaving(true)
    try {
      // Syntax + sign checked here first, with a precise message (unparseable text, a negative
      // amount) — validateTransaction below still runs too (it owns the stateful "refund ≤ already
      // collected" rule, which this syntax check can't know about).
      const syntaxError = validateAmountInput(amount, order.currencyCode, 'positive')
      if (syntaxError) {
        toast({ title: 'Montant invalide', description: syntaxError, variant: 'error' })
        return
      }
      const parsed = parseAmount(amount, order.currencyCode)
      const validation = validateTransaction(order.transactions, { type: effectiveType, amount: parsed }, outstandingAmount(order))
      if (!validation.valid) {
        toast({ title: 'Opération impossible', description: validation.error, variant: 'error' })
        return
      }
      await addTransaction(order.id, { type: effectiveType, amount: parsed, date: Date.now(), method, reference, reason: '' })
      setAmount('')
      setReference('')
      setAdding(false)
    } catch (error) {
      toast({ title: 'Opération impossible', description: error instanceof Error ? error.message : undefined, variant: 'error' })
    } finally {
      setSaving(false)
    }
  }

  async function handleConfirmVoid(transactionId: string) {
    try {
      await voidTransaction(order.id, transactionId, voidReason.trim())
      setVoidingId(null)
      setVoidReason('')
    } catch (error) {
      toast({ title: 'Annulation impossible', description: error instanceof Error ? error.message : undefined, variant: 'error' })
    }
  }

  return (
    <div ref={panelRef} className="scroll-mt-24">
      <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Historique des paiements</h2>
        {!orderIsClosed && (
          <Button type="button" variant={adding ? 'secondary' : 'primary'} className="h-8 px-3 text-xs" onClick={() => setAdding((v) => !v)}>
            {adding ? 'Annuler' : '+ Ajouter'}
          </Button>
        )}
      </div>

      {order.transactions.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">Aucune opération enregistrée.</p>}

      {order.transactions.map((transaction) => {
        // `voidedAt: 0` is a legitimate void timestamp (e.g. a restored legacy record): a
        // truthiness check would wrongly render it as still active, with its "Annuler" button.
        const isVoided = transaction.voidedAt != null
        return (
          <div
            key={transaction.id}
            className={`list-enter flex flex-col gap-1.5 rounded-xl px-3 py-2 text-sm ${isVoided ? 'bg-slate-50/60 dark:bg-slate-800/40' : 'bg-slate-50 dark:bg-slate-800'}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className={`font-medium ${isVoided ? 'text-slate-400 line-through dark:text-slate-500' : 'text-slate-900 dark:text-white'}`}>
                  {TRANSACTION_TYPE_LABELS[transaction.type]}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {new Date(transaction.date).toLocaleDateString('fr-FR')} · {transaction.method || 'Méthode non précisée'}
                  {transaction.reference && ` · ${transaction.reference}`}
                  {transaction.reason && ` · ${transaction.reason}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-semibold ${isVoided ? 'text-slate-400 line-through dark:text-slate-500' : transaction.type.includes('refund') ? 'text-red-600' : 'text-emerald-600'}`}
                >
                  {transaction.type.includes('refund') ? '-' : '+'}
                  {formatMoney(transaction.amount, order.currencyCode)}
                </span>
                {!isVoided && voidingId !== transaction.id && (
                  <button type="button" onClick={() => setVoidingId(transaction.id)} className="text-xs text-slate-500 dark:text-slate-400 underline">
                    Annuler
                  </button>
                )}
              </div>
            </div>

            {isVoided && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Annulée le {new Date(transaction.voidedAt!).toLocaleDateString('fr-FR')}
                {transaction.voidReason ? ` — ${transaction.voidReason}` : ''}
              </p>
            )}

            {voidingId === transaction.id && (
              <div className="flex flex-col gap-2 rounded-lg border border-dashed border-slate-200 p-2 dark:border-slate-700">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cette opération ne sera pas supprimée, mais marquée comme annulée — son historique reste consultable.
                </p>
                <Input
                  value={voidReason}
                  onChange={(event) => setVoidReason(event.target.value)}
                  placeholder="Motif (ex: erreur de saisie)"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-9 flex-1 text-xs"
                    onClick={() => {
                      setVoidingId(null)
                      setVoidReason('')
                    }}
                  >
                    Retour
                  </Button>
                  <Button type="button" variant="danger" className="h-9 flex-1 text-xs" onClick={() => handleConfirmVoid(transaction.id)}>
                    Confirmer l'annulation
                  </Button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {adding && (
        <div className="flex flex-col gap-3 rounded-xl border border-dashed border-slate-200 p-3 dark:border-slate-700">
          <Field label="Type d'opération">
            <Select value={effectiveType} onChange={(event) => setType(event.target.value as TransactionType)}>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {TRANSACTION_TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`Montant (${order.currencyCode})`}>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0" />
          </Field>
          <Field label="Moyen de paiement">
            <Select value={method} onChange={(event) => setMethod(event.target.value)}>
              {settings.paymentMethods.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Référence (optionnel)">
            <Input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="N° transaction, etc." />
          </Field>
          <Button type="button" onClick={handleAdd} disabled={saving}>
            Enregistrer l'opération
          </Button>
        </div>
      )}
      </Card>
    </div>
  )
}
