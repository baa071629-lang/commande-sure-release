import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { CheckCircle2, MessageCircle, RotateCcw, Undo2 } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Amount, Badge, Button, Card, Disclosure, EmptyState, Field, InfoHint, Select } from '../../components/ui'
import { useConfirmDialog } from '../../components/ConfirmDialog'
import { TransactionPanel } from './TransactionPanel'
import { RefundSheet } from './RefundSheet'
import { db } from '../../db/schema'
import { deleteOrder, listOrderStatusHistory, updateOrder } from '../../db/ordersRepo'
import { toast } from '../../store/toastStore'
import { formatMoney } from '../../domain/money'
import type { MinorUnits } from '../../domain/money'
import { totalRefunded } from '../../domain/transactions'
import {
  costOfGoods,
  costsAreEngaged,
  deliveryLoss,
  estimatedNetProfit,
  itemsTotal,
  lineTotal,
  orderTotal,
  outstandingAmount,
  overpaymentAmount,
  realizedProfit,
  collected,
} from '../../domain/profitability'
import {
  CONFIRMATION_STATUS_LABELS,
  DELIVERY_STATUS_LABELS,
  DELIVERY_STATUS_TONE,
  PAYMENT_STATUS_LABELS,
  PAYMENT_STATUS_TONE,
  RETURN_RECOVERY_LABELS,
  orderSourceLabel,
} from '../../domain/labels'
import { DELIVERY_STATUS_ORDER } from '../../domain/types'
import type { ConfirmationStatus, DeliveryStatus, ReturnRecovery } from '../../domain/types'
import { buildConfirmationMessage, buildWhatsAppLink, isPlausibleWhatsAppNumber, normalizePhoneForWhatsApp } from '../../domain/whatsapp'
import { findCountry } from '../../domain/countries'
import { useSettings } from '../../hooks/useSettings'

export function OrderDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const order = useLiveQuery(() => (id ? db.orders.get(id) : undefined), [id])
  const history = useLiveQuery(() => (id ? listOrderStatusHistory(id) : undefined), [id])
  const customer = useLiveQuery(
    () => (order?.customerId ? db.customers.get(order.customerId) : undefined),
    [order?.customerId],
  )
  const { confirm, dialog } = useConfirmDialog()
  const [refundOpen, setRefundOpen] = useState(false)
  const [settleSignal, setSettleSignal] = useState<{ nonce: number; amount: MinorUnits } | null>(null)

  if (!order) {
    return (
      <div className="pb-6">
        <PageHeader title="Commande introuvable" back />
        <div className="p-4">
          <EmptyState title="Commande introuvable" description="Cette commande n'existe plus, ou son identifiant est invalide." />
        </div>
      </div>
    )
  }

  const total = itemsTotal(order)
  const loss = deliveryLoss(order)
  const overpayment = overpaymentAmount(order)
  const totalRefundedAmount = totalRefunded(order.transactions)
  const remaining = outstandingAmount(order)
  const isFailedDelivery = order.deliveryStatus === 'refused' || order.deliveryStatus === 'returned'
  // A delivered order is a real completed sale no matter what `confirmationStatus` says — same
  // "delivered always wins" rule as `isClosedForProjection` in `profitability.ts`.
  const isClosedNoDebt =
    isFailedDelivery || order.deliveryStatus === 'cancelled' || (order.confirmationStatus === 'declined' && order.deliveryStatus !== 'delivered')
  // Confirmation and delivery are set independently in this form — flags the case where the
  // customer declined confirmation but delivery processing is (still) under way, so the seller
  // notices and can resolve it instead of unknowingly shipping a sale that won't happen.
  const hasInconsistentConfirmation =
    order.confirmationStatus === 'declined' && ['preparing', 'shipped', 'in_transit'].includes(order.deliveryStatus)
  const currency = order.currencyCode

  async function handleDelete() {
    const confirmed = await confirm({
      title: 'Supprimer la commande',
      description: 'Cette action est définitive et ne peut pas être annulée.',
      confirmLabel: 'Supprimer',
      destructive: true,
    })
    if (!confirmed) return
    try {
      const outcome = await deleteOrder(order!.id)
      if (outcome === 'archived') {
        toast({
          title: 'Commande archivée',
          description: "Le traitement de cette commande a déjà commencé (ou elle a atteint un résultat final) : elle a été archivée au lieu d'être supprimée, pour ne pas effacer l'historique.",
          variant: 'default',
        })
      }
      navigate('/commandes')
    } catch (error) {
      toast({
        title: 'Suppression impossible',
        description: error instanceof Error ? error.message : 'Cette commande ne peut pas être supprimée.',
        variant: 'error',
      })
    }
  }

  const customerPhoneCode = customer ? findCountry(customer.countryCode)?.phoneCode ?? null : null
  const whatsappMessage = buildConfirmationMessage(order, settings.businessName, currency)
  const whatsappLink = buildWhatsAppLink(order.customerSnapshot.phone, whatsappMessage, settings.whatsappCountryCode, customerPhoneCode)
  const whatsappNumberLooksValid = isPlausibleWhatsAppNumber(
    normalizePhoneForWhatsApp(order.customerSnapshot.phone, settings.whatsappCountryCode, customerPhoneCode),
  )

  return (
    <div className="pb-6">
      {dialog}
      <PageHeader
        title={`Commande #${order.orderNumber}`}
        back
        action={
          <Link to={`/commandes/${order.id}/modifier`}>
            <Button variant="secondary" className="h-9 px-3">
              Modifier
            </Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-3 p-4">
        {/* A. Header: who, how to reach them, where the order stands */}
        <Card className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link to={order.customerId ? `/clients/${order.customerId}` : '#'} className="block truncate text-base font-semibold text-slate-900 dark:text-white">
                {order.customerSnapshot.name}
              </Link>
              <p className="text-sm text-slate-500 dark:text-slate-400">{order.customerSnapshot.phone}</p>
            </div>
            <Badge tone={DELIVERY_STATUS_TONE[order.deliveryStatus]} className="shrink-0">
              {DELIVERY_STATUS_LABELS[order.deliveryStatus]}
            </Badge>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {[order.customerSnapshot.address, order.customerSnapshot.neighborhood, order.customerSnapshot.city].filter(Boolean).join(', ')}
          </p>
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {orderSourceLabel(order.source)} · {new Date(order.createdAt).toLocaleString('fr-FR')}
            </span>
            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-700 transition-transform duration-[var(--duration-sm)] ease-[var(--ease-out)] active:scale-95 dark:bg-emerald-500/10 dark:text-emerald-400"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
          </div>
          {!whatsappNumberLooksValid && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              Ce numéro semble incomplet pour WhatsApp. Vérifiez qu'il inclut l'indicatif pays, ou configurez l'indicatif par défaut dans Réglages.
            </p>
          )}
        </Card>

        {/* B. Financial summary — must be understood at a glance */}
        <Card className="flex flex-col gap-3 border-emerald-600/15 bg-emerald-50/50 dark:border-emerald-500/15 dark:bg-emerald-500/[0.06]">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Total de la commande</span>
            <Amount amount={orderTotal(order)} currencyCode={currency} size="xl" />
          </div>
          <div className="flex items-center justify-between border-t border-emerald-600/10 pt-3 dark:border-emerald-500/10">
            <div className="flex flex-col gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Argent reçu</span>
              <Amount amount={collected(order)} currencyCode={currency} size="md" tone="positive" />
            </div>
            <div className="flex flex-col items-end gap-0.5">
              <span className="cs-eyebrow text-slate-500 dark:text-slate-400">Reste à payer</span>
              <Amount amount={remaining} currencyCode={currency} size="md" tone={remaining > 0 ? 'negative' : 'muted'} />
            </div>
          </div>
          {overpayment > 0 && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
              Trop-perçu : {formatMoney(overpayment, currency)}
            </p>
          )}
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setSettleSignal((prev) => ({ nonce: (prev?.nonce ?? 0) + 1, amount: remaining }))}
              className="flex items-center justify-center gap-1.5 self-start text-sm font-semibold text-emerald-700 underline-offset-2 active:underline dark:text-emerald-400"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Encaisser le solde ({formatMoney(remaining, currency)})
            </button>
          )}
          {collected(order) > 0 && (
            <button
              type="button"
              onClick={() => setRefundOpen(true)}
              className="flex items-center justify-center gap-1.5 self-start text-sm font-medium text-slate-600 underline-offset-2 active:underline dark:text-slate-300"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Rembourser le client
            </button>
          )}
        </Card>
        {refundOpen && <RefundSheet order={order} onClose={() => setRefundOpen(false)} />}

        {/* C. Order progress */}
        <Card className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Suivi de la commande</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Confirmation">
              <Select
                value={order.confirmationStatus}
                onChange={(event) => updateOrder(order.id, { confirmationStatus: event.target.value as ConfirmationStatus })}
              >
                {(Object.keys(CONFIRMATION_STATUS_LABELS) as ConfirmationStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {CONFIRMATION_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Livraison">
              <Select
                value={order.deliveryStatus}
                onChange={(event) => updateOrder(order.id, { deliveryStatus: event.target.value as DeliveryStatus })}
              >
                {DELIVERY_STATUS_ORDER.map((status) => (
                  <option key={status} value={status}>
                    {DELIVERY_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Paiement</span>
            <Badge tone={PAYMENT_STATUS_TONE[order.paymentStatus]}>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</Badge>
          </div>
          {hasInconsistentConfirmation && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              Confirmation refusée mais la livraison est toujours en cours ({DELIVERY_STATUS_LABELS[order.deliveryStatus]}) — vérifiez si cette
              commande doit vraiment continuer à être traitée.
            </p>
          )}
          {isFailedDelivery && (
            <Field label="Devenir du produit">
              <Select
                value={order.returnRecovery ?? ''}
                onChange={(event) => updateOrder(order.id, { returnRecovery: (event.target.value || null) as ReturnRecovery })}
              >
                <option value="">Non précisé</option>
                {(Object.keys(RETURN_RECOVERY_LABELS) as Exclude<ReturnRecovery, null>[]).map((key) => (
                  <option key={key} value={key}>
                    {RETURN_RECOVERY_LABELS[key]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Card>

        {/* D. Products */}
        <Card className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Produits</h2>
          {order.items.map((item, index) => (
            <div key={index} className="flex items-center justify-between text-sm">
              <span className="text-slate-700 dark:text-slate-300">
                {item.quantity} × {item.name}
              </span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-white">{formatMoney(lineTotal(item), currency)}</span>
            </div>
          ))}
          {order.deliveryFeeCharged > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-700 dark:text-slate-300">Livraison facturée</span>
              <span className="font-medium tabular-nums text-slate-900 dark:text-white">{formatMoney(order.deliveryFeeCharged, currency)}</span>
            </div>
          )}
          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2 text-sm font-semibold dark:border-slate-800">
            <span>Total à payer</span>
            <span className="tabular-nums">{formatMoney(orderTotal(order), currency)}</span>
          </div>
          {order.deliveryFeeCharged > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">Dont {formatMoney(total, currency)} de produits.</p>
          )}
        </Card>

        {/* D1. Reprendre : même client, mêmes produits, en une validation */}
        <Link to="/commandes/nouvelle" state={{ duplicateOrderId: order.id }}>
          <Button variant="secondary" className="w-full">
            <RotateCcw className="h-4 w-4" />
            Commander à nouveau
          </Button>
        </Link>

        {/* E. Payment history */}
        <TransactionPanel order={order} settleSignal={settleSignal} />

        {/* F. Delivery */}
        <Card className="flex flex-col gap-2 text-sm">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Livraison</h2>
          <Row label="Livreur" value={order.courier || '—'} />
          <Row label="Facturé au client" value={formatMoney(order.deliveryFeeCharged, currency)} />
          <Row label="Payé au livreur" value={formatMoney(order.deliveryCost + order.additionalDeliveryCosts, currency)} />
          {order.dispatchDate && <Row label="Expédiée le" value={new Date(order.dispatchDate).toLocaleDateString('fr-FR')} />}
          {order.deliveryDate && <Row label="Livrée le" value={new Date(order.deliveryDate).toLocaleDateString('fr-FR')} />}
          {order.returnDate && <Row label="Retournée le" value={new Date(order.returnDate).toLocaleDateString('fr-FR')} />}
          {order.refusalReason && <Row label="Motif" value={order.refusalReason} />}
          {isFailedDelivery && (
            <Row label="Devenir du produit" value={order.returnRecovery ? RETURN_RECOVERY_LABELS[order.returnRecovery] : 'Non précisé'} />
          )}
          {isFailedDelivery && !order.returnRecovery && (
            <InfoHint
              short="Pourquoi c'est demandé"
              detail="Précisez ce qu'est devenu le produit (récupéré revendable, endommagé, perdu, non récupéré) pour que la perte exacte de cette commande soit calculée correctement dans vos statistiques."
            />
          )}
        </Card>

        {/* G. Profitability — useful, but not the first thing a seller needs to see */}
        <Disclosure title="Détail de la rentabilité">
          <Row label="Argent reçu" value={formatMoney(collected(order), currency)} />
          {totalRefundedAmount > 0 && <Row label="Argent remboursé" value={formatMoney(totalRefundedAmount, currency)} danger />}
          <Row
            label="Reste à payer"
            value={formatMoney(outstandingAmount(order), currency)}
            hint={isClosedNoDebt && outstandingAmount(order) === 0 ? "commande close, rien n'est réclamé" : undefined}
          />
          {overpayment > 0 && <Row label="Trop-perçu" value={formatMoney(overpayment, currency)} danger />}
          <Row label="Coût des produits" value={formatMoney(costOfGoods(order), currency)} />
          <Row label="Bénéfice estimé" value={formatMoney(estimatedNetProfit(order), currency)} hint="si tout est encaissé" />
          <Row
            label="Bénéfice réellement encaissé"
            value={formatMoney(realizedProfit(order), currency)}
            hint={costsAreEngaged(order) ? undefined : 'livraison/emballage pas encore engagés'}
            emphasis
          />
          {loss > 0 && <Row label="Perte liée à l'échec de livraison" value={formatMoney(loss, currency)} danger />}
        </Disclosure>

        {order.notes && (
          <Card>
            <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">Notes</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">{order.notes}</p>
          </Card>
        )}

        {history && history.length > 0 && (
          <Disclosure title="Historique des statuts">
            {history.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">
                  {entry.field === 'deliveryStatus' ? 'Livraison' : 'Confirmation'} :{' '}
                  {entry.field === 'deliveryStatus'
                    ? DELIVERY_STATUS_LABELS[entry.fromValue as DeliveryStatus]
                    : CONFIRMATION_STATUS_LABELS[entry.fromValue as ConfirmationStatus]}{' '}
                  →{' '}
                  {entry.field === 'deliveryStatus'
                    ? DELIVERY_STATUS_LABELS[entry.toValue as DeliveryStatus]
                    : CONFIRMATION_STATUS_LABELS[entry.toValue as ConfirmationStatus]}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(entry.changedAt).toLocaleString('fr-FR')}</span>
              </div>
            ))}
          </Disclosure>
        )}

        {order.transactions.length > 0 ? (
          <InfoHint
            short="Pourquoi la suppression est bloquée"
            detail={`Cette commande a un historique de paiement : elle ne peut pas être supprimée. Passez son statut de livraison sur « ${DELIVERY_STATUS_LABELS.cancelled} » ci-dessus pour la clore tout en conservant l'historique.`}
          />
        ) : (
          <Button variant="danger" onClick={handleDelete}>
            Supprimer la commande
          </Button>
        )}
      </div>
    </div>
  )
}

function Row({ label, value, hint, emphasis, danger }: { label: string; value: string; hint?: string; emphasis?: boolean; danger?: boolean }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-slate-500 dark:text-slate-400">
        {label} {hint && <span className="text-xs">({hint})</span>}
      </span>
      <span
        className={`font-medium tabular-nums ${danger ? 'text-red-600' : emphasis ? 'text-emerald-600' : 'text-slate-900 dark:text-white'}`}
      >
        {value}
      </span>
    </div>
  )
}
