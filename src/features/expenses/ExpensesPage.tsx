import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, EmptyState, Select } from '../../components/ui'
import { listExpenses } from '../../db/expensesRepo'
import { formatMoney, splitByCurrency } from '../../domain/money'
import { EXPENSE_CATEGORY_LABELS, totalByCategory, totalExpenses } from '../../domain/expenses'
import { DATE_RANGE_LABELS, rangeStart, type DateRangePreset } from '../../domain/dateRanges'
import { useSettings } from '../../hooks/useSettings'

export function ExpensesPage() {
  const settings = useSettings()
  const allExpenses = useLiveQuery(() => listExpenses()) ?? []
  const [preset, setPreset] = useState<DateRangePreset>('30d')

  const start = rangeStart(preset)
  const inRange = useMemo(() => allExpenses.filter((expense) => expense.date >= start), [allExpenses, start])
  const { matching: expenses, otherCurrencyCount } = useMemo(
    () => splitByCurrency(inRange, settings.currencyCode),
    [inRange, settings.currencyCode],
  )

  const total = useMemo(() => totalExpenses(expenses), [expenses])
  const byCategory = useMemo(() => totalByCategory(expenses), [expenses])

  return (
    <div className="pb-6">
      <PageHeader
        title="Dépenses"
        back
        action={
          <Link to="/plus/depenses/nouvelle">
            <Button className="h-9 px-3">
              <Plus className="h-4 w-4" /> Dépense
            </Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-4 p-4">
        <Select value={preset} onChange={(event) => setPreset(event.target.value as DateRangePreset)}>
          {(Object.keys(DATE_RANGE_LABELS) as DateRangePreset[]).map((key) => (
            <option key={key} value={key}>
              {DATE_RANGE_LABELS[key]}
            </option>
          ))}
        </Select>

        {otherCurrencyCount > 0 && (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            {otherCurrencyCount} dépense{otherCurrencyCount > 1 ? 's' : ''} dans une autre devise non incluse{otherCurrencyCount > 1 ? 's' : ''}.
          </p>
        )}

        <Card>
          <p className="cs-eyebrow text-slate-500 dark:text-slate-400">Total des dépenses générales</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{formatMoney(total, settings.currencyCode)}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hors frais déjà comptés dans chaque commande.
          </p>
        </Card>

        {byCategory.length > 0 && (
          <Card className="flex flex-col gap-2">
            <h2 className="font-semibold text-slate-900 dark:text-white">Par catégorie</h2>
            {byCategory.map(({ category, total: categoryTotal }) => (
              <div key={category} className="flex items-center justify-between text-sm">
                <span className="text-slate-600 dark:text-slate-300">{EXPENSE_CATEGORY_LABELS[category]}</span>
                <span className="font-medium text-slate-900 dark:text-white">{formatMoney(categoryTotal, settings.currencyCode)}</span>
              </div>
            ))}
          </Card>
        )}

        {expenses.length === 0 && (
          <EmptyState
            title="Aucune dépense"
            description="Enregistrez vos dépenses générales (transport, publicité, communication...) pour suivre vos charges réelles."
            action={
              <Link to="/plus/depenses/nouvelle">
                <Button>Ajouter une dépense</Button>
              </Link>
            }
          />
        )}

        <div className="flex flex-col gap-2">
          {expenses.map((expense) => (
            <Link key={expense.id} to={`/plus/depenses/${expense.id}`}>
              <Card className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{EXPENSE_CATEGORY_LABELS[expense.category]}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(expense.date).toLocaleDateString('fr-FR')}
                    {expense.description ? ` · ${expense.description}` : ''}
                  </p>
                </div>
                <span className="font-semibold text-slate-900 dark:text-white">{formatMoney(expense.amount, expense.currencyCode)}</span>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
