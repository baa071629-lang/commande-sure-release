import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { PageHeader } from '../../components/PageHeader'
import { Button, Card, EmptyState } from '../../components/ui'
import { Plus } from 'lucide-react'
import { db } from '../../db/schema'
import { formatMoney } from '../../domain/money'
import { useSettings } from '../../hooks/useSettings'

export function CatalogPage() {
  const settings = useSettings()
  const products = useLiveQuery(() => db.products.orderBy('name').toArray())

  return (
    <div className="pb-6">
      <PageHeader
        title="Catalogue produits"
        back
        action={
          <Link to="/plus/catalogue/nouveau">
            <Button className="h-9 px-3">
              <Plus className="h-4 w-4" /> Produit
            </Button>
          </Link>
        }
      />
      <div className="flex flex-col gap-3 p-4">
        {products?.length === 0 && (
          <EmptyState
            title="Aucun produit"
            description="Ajoutez vos produits pour les insérer rapidement dans vos commandes."
            action={
              <Link to="/plus/catalogue/nouveau">
                <Button>Ajouter un produit</Button>
              </Link>
            }
          />
        )}
        {products?.some((product) => product.currencyAssumed) && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
            La devise de certains produits (marqués "devise à vérifier" ci-dessous) n'a pas pu être déterminée avec certitude lors d'une
            mise à jour de l'application. Ouvrez-les et enregistrez pour confirmer leur devise.
          </p>
        )}
        {products?.map((product) => (
          <Link key={product.id} to={`/plus/catalogue/${product.id}`}>
            <Card className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900 dark:text-white">
                  {product.name} {product.archived && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">(archivé)</span>}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {product.category || 'Sans catégorie'} · Stock: {product.quantity}
                </p>
                {product.currencyCode !== settings.currencyCode && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    En {product.currencyCode}{product.currencyAssumed ? ' — devise à vérifier' : ''}
                  </p>
                )}
                {product.currencyCode === settings.currencyCode && product.currencyAssumed && (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-400">Devise à vérifier</p>
                )}
              </div>
              <div className="text-right">
                {/* Always formatted in the PRODUCT's own currency, never the app's currently selected one — see Product.currencyCode. */}
                <p className="font-semibold text-slate-900 dark:text-white">{formatMoney(product.sellingPrice, product.currencyCode)}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Coût: {formatMoney(product.purchaseCost, product.currencyCode)}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
