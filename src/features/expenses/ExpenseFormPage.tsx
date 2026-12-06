import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, Field, Input, Select, Textarea } from '../../components/ui'
import { useConfirmDialog } from '../../components/ConfirmDialog'
import { db } from '../../db/schema'
import { createExpense, deleteExpense, updateExpense } from '../../db/expensesRepo'
import { listOrders } from '../../db/ordersRepo'
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from '../../domain/expenses'
import { parseAmount, toInputString, currencyDisplayLabel } from '../../domain/money'
import { validateAmountInput } from '../../domain/currencyParser'
import { dateToInputValue, inputValueToDate } from '../../domain/dates'
import { useSettings } from '../../hooks/useSettings'
import { toast } from '../../store/toastStore'
import type { ExpenseCategory } from '../../domain/types'

export function ExpenseFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const existing = useLiveQuery(() => (id ? db.expenses.get(id) : undefined), [id])
  const orders = useLiveQuery(() => listOrders()) ?? []
  const { confirm, dialog } = useConfirmDialog()

  const [amount, setAmount] = useState('')
  // An existing expense keeps its OWN recorded currency — not necessarily the app's current
  // setting. Confirmed real bug fixed: this form used to always validate/parse/save using
  // `settings.currencyCode`, silently re-interpreting (and overwriting) an older expense's amount
  // if the app's currency had since changed. Only a brand-new expense uses the app's current one.
  const [currencyCode, setCurrencyCode] = useState(settings.currencyCode)
  const [category, setCategory] = useState<ExpenseCategory>('autre')
  const [date, setDate] = useState(dateToInputValue(Date.now()))
  const [description, setDescription] = useState('')
  const [orderId, setOrderId] = useState<string | null>(null)

  // For a NEW expense, keep following the app's current currency setting — `useState`'s initial
  // value only runs once, so without this a brand-new expense created before `useSettings()`'s live
  // query has resolved would get stuck on the fallback currency instead of the real one.
  useEffect(() => {
    if (!existing) setCurrencyCode(settings.currencyCode)
  }, [settings.currencyCode, existing])

  // Confirmed real bug fixed (same root cause as ProductFormPage/OrderFormPage/CustomerFormPage):
  // depending on `existing` itself re-ran this effect — silently discarding an in-progress edit —
  // any time the live query re-fired a new object reference for the SAME record. `existing?.id`
  // only (re-)populates the form when editing starts or the id genuinely changes.
  useEffect(() => {
    if (!existing) return
    setCurrencyCode(existing.currencyCode)
    setAmount(toInputString(existing.amount, existing.currencyCode))
    setCategory(existing.category)
    setDate(dateToInputValue(existing.date))
    setDescription(existing.description)
    setOrderId(existing.orderId)
  }, [existing?.id])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const amountError = validateAmountInput(amount, currencyCode, 'positive') // a 0-amount expense doesn't make sense
    if (amountError) {
      toast({ title: 'Montant invalide', description: amountError, variant: 'error' })
      return
    }
    const data = {
      amount: parseAmount(amount, currencyCode),
      currencyCode,
      category,
      date: inputValueToDate(date) ?? Date.now(),
      description: description.trim(),
      orderId,
    }
    if (id && !existing) {
      toast({ title: 'Dépense introuvable', description: "Cette dépense n'existe plus. Aucun doublon n'a été créé.", variant: 'error' })
      return
    }
    try {
      if (id && existing) {
        await updateExpense(id, data)
      } else {
        await createExpense(data)
      }
      navigate('/plus/depenses')
    } catch (error) {
      toast({
        title: 'Enregistrement impossible',
        description: error instanceof Error ? error.message : 'Vérifiez le stockage de l\'appareil et réessayez.',
        variant: 'error',
      })
    }
  }

  async function handleDelete() {
    if (!id) return
    const confirmed = await confirm({
      title: 'Supprimer cette dépense',
      description: 'Cette action est définitive.',
      confirmLabel: 'Supprimer',
      destructive: true,
    })
    if (!confirmed) return
    await deleteExpense(id)
    navigate('/plus/depenses')
  }

  return (
    <div className="pb-6">
      {dialog}
      <PageHeader title={id ? 'Modifier la dépense' : 'Nouvelle dépense'} back />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-4">
        <Card className="flex flex-col gap-4">
          {existing && currencyCode !== settings.currencyCode && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
              Cette dépense a été enregistrée en {currencyDisplayLabel(currencyCode)}, différent de la devise actuellement sélectionnée
              ({currencyDisplayLabel(settings.currencyCode)}). Sa devise d'origine est conservée.
            </p>
          )}
          <Field label={`Montant (${currencyDisplayLabel(currencyCode)})`}>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required placeholder="0" />
          </Field>
          <Field label="Catégorie">
            <Select value={category} onChange={(event) => setCategory(event.target.value as ExpenseCategory)}>
              {EXPENSE_CATEGORIES.map((key) => (
                <option key={key} value={key}>
                  {EXPENSE_CATEGORY_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
          </Field>
          <Field label="Description (optionnel)">
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
          </Field>
          <Field label="Commande associée (optionnel)">
            <Select value={orderId ?? ''} onChange={(event) => setOrderId(event.target.value || null)}>
              <option value="">Aucune — dépense générale</option>
              {orders.map((order) => (
                <option key={order.id} value={order.id}>
                  #{order.orderNumber} · {order.customerSnapshot.name}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Lier une commande sert uniquement à retrouver cette dépense plus tard — elle n'est jamais déduite une deuxième fois du
            bénéfice de cette commande.
          </p>
        </Card>

        <Button type="submit" disabled={Boolean(id && !existing)}>{id ? 'Enregistrer les modifications' : 'Ajouter la dépense'}</Button>
        {id && (
          <Button type="button" variant="danger" onClick={handleDelete}>
            Supprimer la dépense
          </Button>
        )}
      </form>
    </div>
  )
}
