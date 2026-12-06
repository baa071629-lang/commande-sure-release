import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui'
import { db } from '../../db/schema'
import { createOrder, updateOrder, addTransaction, listOrders } from '../../db/ordersRepo'
import { createCustomer } from '../../db/customersRepo'
import { listAllProducts } from '../../db/productsRepo'
import { listZonePricing, recordZoneUsage } from '../../db/deliveryZonePricingRepo'
import { useSettings } from '../../hooks/useSettings'
import { ItemsEditor } from './ItemsEditor'
import { CustomerPicker } from './CustomerPicker'
import { parseAmount, toInputString, formatMoney, currencyDisplayLabel } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { itemsTotal, orderTotal } from '../../domain/profitability'
import { findZonePricing } from '../../domain/deliveryPricing'
import { mostUsedPaymentMethod } from '../../domain/paymentMethodStats'
import { dateToInputValue, inputValueToDate } from '../../domain/dates'
import { DELIVERY_STATUS_LABELS, CONFIRMATION_STATUS_LABELS, RETURN_RECOVERY_LABELS } from '../../domain/labels'
import { DELIVERY_STATUS_ORDER } from '../../domain/types'
import { toast } from '../../store/toastStore'
import type {
  Customer,
  CustomerSnapshot,
  OrderItem,
  ConfirmationStatus,
  DeliveryStatus,
  ReturnRecovery,
} from '../../domain/types'

const emptySnapshot: CustomerSnapshot = { name: '', phone: '', city: '', neighborhood: '', address: '', landmark: '' }

const STEPS = ['Client', 'Produits', 'Livraison', 'Paiement'] as const

export function OrderFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  // "Reprendre" (depuis la fiche commande) et "Express" (saisie une page) transitent par
  // location.state : aucun changement de la logique de sauvegarde, juste du pré-remplissage
  // et de la présentation. Un refresh perd l'état → retour au formulaire guidé vide (sûr).
  const [expressMode, setExpressMode] = useState(
    () => (location.state as { express?: boolean } | null)?.express === true,
  )
  const isExpress = !id && expressMode
  const duplicateOrderId = !id
    ? ((location.state as { duplicateOrderId?: string } | null)?.duplicateOrderId ?? null)
    : null
  const duplicateOrder = useLiveQuery(
    () => (duplicateOrderId ? db.orders.get(duplicateOrderId) : undefined),
    [duplicateOrderId],
  )
  const duplicatedRef = useRef(false)
  const settings = useSettings()
  const existing = useLiveQuery(() => (id ? db.orders.get(id) : undefined), [id])
  const currencyCode = existing?.currencyCode ?? settings.currencyCode

  const [customerId, setCustomerId] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<CustomerSnapshot>(emptySnapshot)
  const [items, setItems] = useState<OrderItem[]>([])
  const [source, setSource] = useState(settings.orderSources[0] ?? 'whatsapp')
  const [confirmationStatus, setConfirmationStatus] = useState<ConfirmationStatus>('pending')
  const [deliveryStatus, setDeliveryStatus] = useState<DeliveryStatus>('new')
  const [paymentMethod, setPaymentMethod] = useState(settings.paymentMethods[0] ?? '')
  const [paymentMethodTouched, setPaymentMethodTouched] = useState(false)
  const [initialPayment, setInitialPayment] = useState('0')
  const [deliveryFeeCharged, setDeliveryFeeCharged] = useState('0')
  const [deliveryCost, setDeliveryCost] = useState('0')
  const [additionalDeliveryCosts, setAdditionalDeliveryCosts] = useState('0')
  const [packagingCost, setPackagingCost] = useState('0')
  const [packagingCostTouched, setPackagingCostTouched] = useState(false)
  const [advertisingAllocation, setAdvertisingAllocation] = useState('0')
  const [additionalExpenses, setAdditionalExpenses] = useState('0')
  const [courier, setCourier] = useState('')
  const [dispatchDate, setDispatchDate] = useState('')
  const [deliveryDate, setDeliveryDate] = useState('')
  const [returnDate, setReturnDate] = useState('')
  const [refusalReason, setRefusalReason] = useState('')
  const [returnRecovery, setReturnRecovery] = useState<ReturnRecovery>(null)
  const [notes, setNotes] = useState('')
  const [step, setStep] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)

  // Confirmed real bug fixed (same root cause as ProductFormPage/CustomerFormPage/ExpenseFormPage):
  // depending on `existing` itself re-ran this effect — silently discarding an in-progress edit of
  // every field below — any time the live query re-fired a new object reference for the SAME
  // order. `existing?.id` only (re-)populates the form when editing starts or the id genuinely
  // changes, never again while the seller is still editing that same order.
  useEffect(() => {
    if (!existing) return
    setCustomerId(existing.customerId)
    setSnapshot(existing.customerSnapshot)
    setItems(existing.items)
    setSource(existing.source)
    setConfirmationStatus(existing.confirmationStatus)
    setDeliveryStatus(existing.deliveryStatus)
    setPaymentMethod(existing.paymentMethod)
    setDeliveryFeeCharged(toInputString(existing.deliveryFeeCharged, existing.currencyCode))
    setDeliveryCost(toInputString(existing.deliveryCost, existing.currencyCode))
    setAdditionalDeliveryCosts(toInputString(existing.additionalDeliveryCosts, existing.currencyCode))
    setPackagingCost(toInputString(existing.packagingCost, existing.currencyCode))
    setAdvertisingAllocation(toInputString(existing.advertisingAllocation, existing.currencyCode))
    setAdditionalExpenses(toInputString(existing.additionalExpenses, existing.currencyCode))
    setCourier(existing.courier)
    setDispatchDate(dateToInputValue(existing.dispatchDate))
    setDeliveryDate(dateToInputValue(existing.deliveryDate))
    setReturnDate(dateToInputValue(existing.returnDate))
    setRefusalReason(existing.refusalReason)
    setReturnRecovery(existing.returnRecovery)
    setNotes(existing.notes)
    // An already-saved order's packaging cost is historical fact — never silently recomputed.
    setPackagingCostTouched(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.id])

  const products = useLiveQuery(() => listAllProducts()) ?? []

  // Confirmed real bug fixed: the packaging cost used to be copied from whichever catalog product
  // happened to be selected FIRST, ignoring quantity and every other item on the order — an
  // order-dependent, non-deterministic result. It's now the deterministic sum of each item's own
  // catalog packaging cost times its quantity, recomputed from the full item list on every change,
  // for as long as the seller hasn't manually overridden the suggested total themselves.
  useEffect(() => {
    if (existing || packagingCostTouched) return
    const suggested = items.reduce((total, item) => {
      if (!item.productId) return total
      const product = products.find((candidate) => candidate.id === item.productId)
      return total + (product ? product.packagingCost * item.quantity : 0)
    }, 0)
    setPackagingCost(toInputString(suggested, currencyCode))
  }, [items, products, existing, packagingCostTouched, currencyCode])

  const isSimple = settings.uiMode === 'simple'
  const currentTotal = orderTotal({ items, deliveryFeeCharged: parseAmount(deliveryFeeCharged, currencyCode) })

  const zones = useLiveQuery(() => listZonePricing()) ?? []
  const pastOrders = useLiveQuery(() => (id ? undefined : listOrders()), [id])

  // `useSettings()` returns a synchronous fallback until the live query resolves. A state
  // initialized from that fallback would otherwise stay stuck on a source/method that no longer
  // exists in Settings after the seller customized them. Editing an existing order keeps its own
  // recorded values (loaded by the effect above).
  useEffect(() => {
    if (id) return
    if (settings.orderSources.length > 0 && !settings.orderSources.includes(source)) setSource(settings.orderSources[0])
    if (settings.paymentMethods.length > 0 && !settings.paymentMethods.includes(paymentMethod)) setPaymentMethod(settings.paymentMethods[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.orderSources, settings.paymentMethods, id])

  // Suggest the payment method used most often in the past, but only for a brand-new order and
  // only while the seller hasn't touched the field themselves.
  useEffect(() => {
    if (id || paymentMethodTouched || !pastOrders) return
    const suggestion = mostUsedPaymentMethod(pastOrders, settings.paymentMethods)
    if (suggestion && suggestion !== paymentMethod) setPaymentMethod(suggestion)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, pastOrders, paymentMethodTouched])

  // Suggest the fee/courier usually used for this city+neighborhood — only when creating a new
  // order and only while the delivery fields are still untouched, so it never fights the seller's
  // own edits (e.g. typing over a suggestion, or editing an already-saved order).
  useEffect(() => {
    if (id) return
    const match = findZonePricing(zones, snapshot.city, snapshot.neighborhood, currencyCode)
    if (!match) return
    if (deliveryFeeCharged === '0' && courier === '') {
      setDeliveryFeeCharged(toInputString(match.feeCharged, currencyCode))
      setDeliveryCost(toInputString(match.deliveryCost, currencyCode))
      setCourier(match.courier)
      toast({
        title: 'Tarif habituel suggéré',
        description: `${snapshot.neighborhood || snapshot.city} : tarif déjà utilisé repris automatiquement.`,
        variant: 'default',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.city, snapshot.neighborhood, zones, id])

  // "Commander à nouveau" : recopie une commande existante dans ce nouveau formulaire.
  // Les dates et l'acompte repartent de zéro (nouvelle commande, nouvelle chronologie) ;
  // les statuts repartent à pending/new. Ne s'exécute qu'une fois, à l'arrivée.
  useEffect(() => {
    if (!duplicateOrder || duplicatedRef.current || id) return
    duplicatedRef.current = true
    const sameCurrency = duplicateOrder.currencyCode === currencyCode
    setCustomerId(duplicateOrder.customerId)
    setSnapshot({ ...duplicateOrder.customerSnapshot })
    setItems(duplicateOrder.items.map((item) => ({ ...item })))
    setSource(duplicateOrder.source)
    setConfirmationStatus('pending')
    setDeliveryStatus('new')
    setPaymentMethod(duplicateOrder.paymentMethod)
    setPaymentMethodTouched(true)
    setCourier(duplicateOrder.courier)
    if (sameCurrency) {
      setDeliveryFeeCharged(toInputString(duplicateOrder.deliveryFeeCharged, duplicateOrder.currencyCode))
      setDeliveryCost(toInputString(duplicateOrder.deliveryCost, duplicateOrder.currencyCode))
      setAdditionalDeliveryCosts(toInputString(duplicateOrder.additionalDeliveryCosts, duplicateOrder.currencyCode))
      setPackagingCost(toInputString(duplicateOrder.packagingCost, duplicateOrder.currencyCode))
      setPackagingCostTouched(true)
      setAdvertisingAllocation(toInputString(duplicateOrder.advertisingAllocation, duplicateOrder.currencyCode))
      setAdditionalExpenses(toInputString(duplicateOrder.additionalExpenses, duplicateOrder.currencyCode))
    } else {
      toast({
        title: 'Devise différente',
        description: 'Client et produits repris, mais les montants sont à re-saisir (devise différente).',
        variant: 'default',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duplicateOrder, currencyCode, id])

  async function handleSubmit(event?: React.FormEvent) {
    event?.preventDefault()
    if (submittingRef.current) return // one tap = one order / one payment, even on a fast double-tap
    submittingRef.current = true
    setSubmitting(true)
    try {

    // Checks run in the same order as the wizard's own steps (Client → Produits → Livraison →
    // Paiement), so when several things need fixing the seller is guided forward progressively
    // instead of being bounced backward and forward between steps.
    if (!customerId && (!snapshot.name.trim() || !snapshot.phone.trim())) {
      toast({ title: 'Informations client manquantes', description: 'Renseignez au moins le nom et le téléphone.', variant: 'error' })
      setStep(0)
      return
    }

    if (items.length === 0) {
      toast({ title: 'Produit manquant', description: 'Ajoutez au moins un produit à la commande.', variant: 'error' })
      setStep(1)
      return
    }

    const deliveryStepFields: Array<[string, string]> = [
      ['Livraison facturée au client', deliveryFeeCharged],
      ['Payé au livreur', deliveryCost],
      ['Frais de livraison supplémentaires', additionalDeliveryCosts],
      ['Emballage', packagingCost],
      ['Publicité', advertisingAllocation],
      ['Autres frais', additionalExpenses],
    ]
    for (const [label, value] of deliveryStepFields) {
      const error = validateAmountInput(value, currencyCode, 'nonNegative') // a fee/cost can be 0, never negative
      if (error) {
        toast({ title: `${label} : montant invalide`, description: error, variant: 'error' })
        setStep(2)
        return
      }
    }

    const initialPaymentError = validateAmountInput(initialPayment, currencyCode, 'nonNegative') // 0 means "nothing paid yet"
    if (initialPaymentError) {
      toast({ title: 'Montant déjà reçu : invalide', description: initialPaymentError, variant: 'error' })
      setStep(3)
      return
    }

    // An edit URL with an unknown ID (or a backup restored while the form was open) must never
    // silently create a duplicate entity instead of updating the intended one.
    if (id && !existing) {
      toast({ title: 'Commande introuvable', description: 'Cette commande n\'existe plus. Aucune commande n\'a été créée.', variant: 'error' })
      return
    }

    let finalCustomerId = customerId
    if (!finalCustomerId) {
      const customer = await createCustomer({ ...snapshot, secondPhone: '', countryCode: settings.countryCode, notes: '' })
      finalCustomerId = customer.id
    }

    const showRefusalReason = deliveryStatus === 'refused' || deliveryStatus === 'returned'

    const data = {
      customerId: finalCustomerId,
      customerSnapshot: snapshot,
      items,
      source,
      confirmationStatus,
      deliveryStatus,
      paymentMethod,
      currencyCode,
      deliveryFeeCharged: parseAmount(deliveryFeeCharged, currencyCode),
      deliveryCost: parseAmount(deliveryCost, currencyCode),
      additionalDeliveryCosts: parseAmount(additionalDeliveryCosts, currencyCode),
      packagingCost: parseAmount(packagingCost, currencyCode),
      advertisingAllocation: parseAmount(advertisingAllocation, currencyCode),
      additionalExpenses: parseAmount(additionalExpenses, currencyCode),
      courier,
      dispatchDate: inputValueToDate(dispatchDate),
      deliveryDate: inputValueToDate(deliveryDate),
      returnDate: inputValueToDate(returnDate),
      refusalReason,
      returnRecovery: showRefusalReason ? returnRecovery : null,
      notes,
      transactions: existing?.transactions ?? [],
    }

    // Remember a zone tariff only when a NEW order is created. Re-saving an old order would
    // otherwise overwrite the zone's usual tariff with a historical correction and inflate usageCount.
    if (!id && (snapshot.city.trim() || snapshot.neighborhood.trim())) {
      await recordZoneUsage({
        city: snapshot.city,
        neighborhood: snapshot.neighborhood,
        currencyCode,
        feeCharged: data.deliveryFeeCharged,
        deliveryCost: data.deliveryCost,
        courier: data.courier,
      })
    }

    if (id && existing) {
      await updateOrder(id, data)
      navigate(`/commandes/${id}`)
    } else {
      const order = await createOrder(data)
      const initialAmount = parseAmount(initialPayment, currencyCode)
      if (initialAmount > 0) {
        await addTransaction(order.id, {
          type: initialAmount >= currentTotal ? 'full_payment' : 'advance',
          amount: initialAmount,
          date: Date.now(),
          method: paymentMethod,
          reference: '',
          reason: '',
        })
      }
      navigate(`/commandes/${order.id}`)
    }
    } catch (error) {
      toast({
        title: 'Enregistrement impossible',
        description: error instanceof Error ? error.message : 'Vérifiez votre connexion et réessayez.',
        variant: 'error',
      })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const showRefusalReason = deliveryStatus === 'refused' || deliveryStatus === 'returned'

  function goTo(index: number) {
    setStep(Math.max(0, Math.min(STEPS.length - 1, index)))
  }

  return (
    <div className="pb-6">
      <PageHeader title={id ? 'Modifier la commande' : 'Nouvelle commande'} back />

      {!isExpress && (
      <div className="cs-steps flex items-center gap-2 px-4 pb-2">
        {STEPS.map((label, index) => (
          <button
            key={label}
            type="button"
            onClick={() => goTo(index)}
            className={`flex flex-1 flex-col items-center gap-1 rounded-lg py-2 text-xs font-medium transition ${
              index === step
                ? 'bg-emerald-600 text-white'
                : index < step
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <span>{index + 1}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
        {isExpress && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-600/20 bg-emerald-50 px-4 py-3 dark:border-emerald-500/20 dark:bg-emerald-500/10">
            <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Mode express — tout tient sur une page, dans l'ordre habituel.</p>
            <button type="button" onClick={() => setExpressMode(false)} className="shrink-0 text-xs font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-300">
              Mode guidé
            </button>
          </div>
        )}
        {!isExpress && !id && step === 0 && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800">
            <p className="text-xs text-slate-600 dark:text-slate-300">Pressé ? Toute la saisie sur une seule page.</p>
            <button type="button" onClick={() => setExpressMode(true)} className="shrink-0 text-xs font-semibold text-emerald-700 underline underline-offset-2 dark:text-emerald-300">
              Mode express
            </button>
          </div>
        )}
        {(isExpress || step === 0) && (
          <section className="flex flex-col gap-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">Client</h2>
            <CustomerPicker
              customerId={customerId}
              snapshot={snapshot}
              onSelectCustomer={(customer: Customer) => {
                setCustomerId(customer.id)
                setSnapshot({
                  name: customer.name,
                  phone: customer.phone,
                  city: customer.city,
                  neighborhood: customer.neighborhood,
                  address: customer.address,
                  landmark: customer.landmark,
                })
              }}
              onChangeSnapshot={setSnapshot}
              onClearCustomer={() => {
                setCustomerId(null)
                setSnapshot(emptySnapshot)
              }}
            />
            {/* En mode Simple, la source et la confirmation restent aux valeurs par défaut
                (WhatsApp / En attente) : un commerçant pressé ne doit pas s'arrêter sur des
                champs de classement — la confirmation se fera de toute façon sur la fiche. */}
            {!isSimple && (
              <Field label="Source de la commande">
                <Select value={source} onChange={(event) => setSource(event.target.value)}>
                  {settings.orderSources.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {!isSimple && (
              <Field label="Confirmation client">
                <Select value={confirmationStatus} onChange={(event) => setConfirmationStatus(event.target.value as ConfirmationStatus)}>
                  {(Object.keys(CONFIRMATION_STATUS_LABELS) as ConfirmationStatus[]).map((status) => (
                    <option key={status} value={status}>
                      {CONFIRMATION_STATUS_LABELS[status]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {!isSimple && (
              <Field label="Notes internes">
                <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
              </Field>
            )}
          </section>
        )}

        {(isExpress || step === 1) && (
          <section className="flex flex-col gap-2">
            <h2 className="font-semibold text-slate-900 dark:text-white">Produits</h2>
            <ItemsEditor items={items} onChange={setItems} currencyCode={currencyCode} />
            <Card className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-sm text-slate-500 dark:text-slate-400">
                <span>Sous-total produits</span>
                <span>{formatMoney(itemsTotal({ items }), currencyCode)}</span>
              </div>
              <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                <span>Total à payer par le client</span>
                <span>{formatMoney(currentTotal, currencyCode)}</span>
              </div>
            </Card>
          </section>
        )}

        {(isExpress || step === 2) && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold text-slate-900 dark:text-white">Livraison</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ville">
              <Input value={snapshot.city} onChange={(event) => setSnapshot({ ...snapshot, city: event.target.value })} placeholder="Ex: Dakar" />
            </Field>
            <Field label="Quartier">
              <Input
                value={snapshot.neighborhood}
                onChange={(event) => setSnapshot({ ...snapshot, neighborhood: event.target.value })}
                placeholder="Ex: Pikine"
              />
            </Field>
          </div>
          <Field label="Adresse précise">
            <Input value={snapshot.address} onChange={(event) => setSnapshot({ ...snapshot, address: event.target.value })} />
          </Field>
          {/* En mode Simple, le repère attendra : ville + quartier + adresse suffisent à
              créer la commande, le détail se complète à l'expédition si besoin. */}
          {!isSimple && (
            <Field label="Repère à proximité (optionnel)">
              <Input
                value={snapshot.landmark}
                onChange={(event) => setSnapshot({ ...snapshot, landmark: event.target.value })}
                placeholder="Ex: en face de la pharmacie"
              />
            </Field>
          )}
          {/* En mode Simple, le statut reste "Nouvelle" à la création : il avancera sur la
              fiche de suivi, pas ici. Le livreur se choisit à l'expédition (suggestion auto). */}
          {!isSimple && (
            <Field label="Statut de livraison">
              <Select value={deliveryStatus} onChange={(event) => setDeliveryStatus(event.target.value as DeliveryStatus)}>
                {DELIVERY_STATUS_ORDER.map((status) => (
                  <option key={status} value={status}>
                    {DELIVERY_STATUS_LABELS[status]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {!isSimple && (
            <Field label="Livreur / société">
              <Input list="couriers" value={courier} onChange={(event) => setCourier(event.target.value)} />
              <datalist id="couriers">
                {settings.deliveryCouriers.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </Field>
          )}
          <div className="flex flex-col gap-3">
            <Field label={`Livraison facturée au client (${currencyDisplayLabel(currencyCode)})`}>
              <Input inputMode="decimal" value={deliveryFeeCharged} onChange={(event) => setDeliveryFeeCharged(event.target.value)} />
            </Field>
            <Field label={`Payé au livreur (${currencyDisplayLabel(currencyCode)})`}>
              <Input inputMode="decimal" value={deliveryCost} onChange={(event) => setDeliveryCost(event.target.value)} />
            </Field>
          </div>
          {!isSimple && (
            <Field label={`Frais de livraison supplémentaires (${currencyDisplayLabel(currencyCode)})`}>
              <Input inputMode="decimal" value={additionalDeliveryCosts} onChange={(event) => setAdditionalDeliveryCosts(event.target.value)} />
            </Field>
          )}
          {!isSimple && (
            <div className="grid grid-cols-3 gap-3">
              <Field label="Expédition">
                <Input type="date" value={dispatchDate} onChange={(event) => setDispatchDate(event.target.value)} />
              </Field>
              <Field label="Livraison">
                <Input type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} />
              </Field>
              <Field label="Retour">
                <Input type="date" value={returnDate} onChange={(event) => setReturnDate(event.target.value)} />
              </Field>
            </div>
          )}
          {showRefusalReason && (
            <>
              <Field label="Motif du refus / retour">
                <Textarea value={refusalReason} onChange={(event) => setRefusalReason(event.target.value)} />
              </Field>
              <Field label="Que devient le produit ?">
                <Select
                  value={returnRecovery ?? ''}
                  onChange={(event) => setReturnRecovery((event.target.value || null) as ReturnRecovery)}
                >
                  <option value="">Non précisé</option>
                  {(Object.keys(RETURN_RECOVERY_LABELS) as Exclude<ReturnRecovery, null>[]).map((key) => (
                    <option key={key} value={key}>
                      {RETURN_RECOVERY_LABELS[key]}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          )}

          <h2 className="mt-2 font-semibold text-slate-900 dark:text-white">Coûts</h2>
          <div className={`grid gap-3 ${isSimple ? 'grid-cols-1' : 'grid-cols-3'}`}>
            <Field label={`Emballage (${currencyDisplayLabel(currencyCode)})`}>
              <Input
                inputMode="decimal"
                value={packagingCost}
                onChange={(event) => {
                  setPackagingCost(event.target.value)
                  setPackagingCostTouched(true)
                }}
              />
            </Field>
            {!isSimple && (
              <Field label={`Publicité (${currencyDisplayLabel(currencyCode)})`}>
                <Input inputMode="decimal" value={advertisingAllocation} onChange={(event) => setAdvertisingAllocation(event.target.value)} />
              </Field>
            )}
            {!isSimple && (
              <Field label={`Autres frais (${currencyDisplayLabel(currencyCode)})`}>
                <Input inputMode="decimal" value={additionalExpenses} onChange={(event) => setAdditionalExpenses(event.target.value)} />
              </Field>
            )}
          </div>
          {!packagingCostTouched && !existing && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Suggestion auto depuis le catalogue — modifiable.
            </p>
          )}
        </section>
        )}

        {(isExpress || step === 3) && (
          <section className="flex flex-col gap-3">
            <h2 className="font-semibold text-slate-900 dark:text-white">Paiement</h2>
            <Field label="Méthode de paiement">
              <Select
                value={paymentMethod}
                onChange={(event) => {
                  setPaymentMethod(event.target.value)
                  setPaymentMethodTouched(true)
                }}
              >
                {settings.paymentMethods.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </Select>
            </Field>
            {!id && (
              <>
                <Field label={`Montant déjà reçu (${currencyDisplayLabel(currencyCode)})`}>
                  <Input inputMode="decimal" value={initialPayment} onChange={(event) => setInitialPayment(event.target.value)} />
                </Field>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  0 si rien n'est encore payé — la suite se gère sur la fiche.
                </p>
              </>
            )}
          </section>
        )}

        {isSimple && (isExpress || step === 0) && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Champs masqués (source, livreur, repère…) : Réglages → Mode d'affichage → Avancé.
          </p>
        )}
        {isExpress ? (
          <Button type="button" onClick={() => handleSubmit()} className="w-full" disabled={submitting}>
            Créer la commande
          </Button>
        ) : (
        <div className="flex gap-3">
          {step > 0 && (
            <Button type="button" variant="secondary" onClick={() => goTo(step - 1)} className="flex-1">
              Précédent
            </Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button type="button" onClick={() => goTo(step + 1)} className="flex-1">
              Suivant
            </Button>
          ) : (
            // Confirmed real bug fixed: this used to be `type="submit"` — the ONLY button in the
            // wizard whose `type` differs from the "Suivant" button it replaces at the exact same
            // screen position. A tap/click whose press-and-release straddled that exact re-render
            // (reproduced with real mouse clicks at any delay and real touch taps, never with a
            // plain `element.click()`) could activate the newly-rendered submit button natively,
            // submitting the order immediately and skipping this Paiement step outright. Calling
            // `handleSubmit` directly keeps every button in this wizard permanently `type="button"`,
            // so there is never a button-type swap at this position for a tap to land on.
            <Button type="button" onClick={() => handleSubmit()} className="flex-1" disabled={submitting || Boolean(id && !existing)}>
              {id ? 'Enregistrer les modifications' : 'Créer la commande'}
            </Button>
          )}
        </div>
        )}
      </form>
    </div>
  )
}
