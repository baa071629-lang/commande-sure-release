# FINANCIAL_RULES.md — Moteur financier de Commande Sûre

Ce document définit précisément chaque notion financière utilisée dans l'application et la formule exacte qui la calcule. **Une seule implémentation fait foi : `src/domain/profitability.ts`, `src/domain/transactions.ts` et `src/domain/statistics.ts`.** Aucun écran ne doit recalculer ces valeurs lui-même — il doit toujours appeler ces fonctions.

Toutes les sommes sont des **entiers** représentant la plus petite unité de la devise (jamais de nombres à virgule flottante).

## 1. Modèle de données d'une commande

Chaque commande (`Order`) porte :
- `items[]` : lignes de produits (prix de vente unitaire, coût unitaire, quantité).
- `deliveryFeeCharged` : frais de livraison **facturés au client** (fait partie de ce qu'il doit payer).
- `deliveryCost` + `additionalDeliveryCosts` : frais de livraison **réellement payés au livreur** (une dépense, indépendante de ce qui est facturé au client).
- `packagingCost`, `advertisingAllocation`, `additionalExpenses` : autres dépenses liées à cette commande.
- `transactions[]` : historique complet des mouvements d'argent (voir section 3).
- `currencyCode` : devise figée au moment de la création de la commande (voir section 5).
- `returnRecovery` : devenir du produit en cas de refus/retour (voir section 4).

## 2. Définitions et formules

| Terme | Formule | Fonction |
|---|---|---|
| **Sous-total produits** | Σ (prix de vente unitaire × quantité) | `itemsTotal()` |
| **Coût des marchandises vendues** | Σ (coût unitaire × quantité) | `costOfGoods()` |
| **Total à payer par le client** | sous-total produits + frais de livraison facturés | `orderTotal()` |
| **Dépenses de la commande** | emballage + livraison payée + frais suppl. + publicité + autres frais (**n'inclut jamais** les frais facturés au client) | `orderCosts()` |
| **Marge brute** | sous-total produits − coût des marchandises | `grossProfit()` |
| **Montant encaissé (net)** | Σ paiements − Σ remboursements, calculé depuis l'historique de transactions | `collected()` |
| **Reste à payer** | total à payer − montant encaissé net, **jamais négatif, et toujours 0 pour une commande refusée/retournée/annulée** (voir 2ter) | `outstandingAmount()` |
| **Trop-perçu** | montant encaissé net − total à payer, si positif (jamais une valeur négative sur le reste à payer) | `overpaymentAmount()` |
| **Profit net estimé** | total à payer − coût des marchandises − dépenses (hypothèse : tout sera payé) | `estimatedNetProfit()` |
| **Profit réellement réalisé (par commande)** | montant encaissé net − coût des marchandises − coûts engagés | `realizedProfit()` |
| **Chiffre d'affaires prévisionnel** | Σ (total à payer) de toutes les commandes non annulées | `summarize().revenueProjected` |
| **Chiffre d'affaires livré** | Σ (total à payer) des commandes **livrées uniquement** | `summarize().revenueDelivered` |
| **Perte liée à un échec de livraison** | voir section 4 | `deliveryLoss()` |

**Règle absolue :** le "profit net estimé" est une **projection** qui suppose un encaissement complet — il ne doit jamais être présenté comme de l'argent en main. Seul le "profit réellement réalisé" représente de l'argent effectivement encaissé. Une commande encore en attente de paiement n'est **jamais** un bénéfice réalisé.

### 2ter. Reste à payer et trop-perçu (depuis le 2026-12-04, correction d'audit critique)

Une commande **refusée, retournée ou annulée** est close : le client n'est plus jamais relancé pour la différence entre ce qu'il a payé et le total de la commande. `outstandingAmount()` retourne donc **0** pour ces trois statuts, quel que soit le montant réellement encaissé — ce montant reste visible tel quel dans `collected()`/l'historique des transactions, jamais automatiquement présumé remboursé en l'absence d'une transaction de remboursement explicite.

```
reste à payer = 0                                          si statut ∈ {refusée, retournée, annulée}
reste à payer = max(0, total à payer − encaissé net)        sinon
```

Le reste à payer n'est **jamais négatif** : un encaissement supérieur au total (trop-perçu, ex. le client a payé 60 000 pour une commande de 50 000) donne un reste à payer de 0 et un trop-perçu visible de 10 000 — jamais "−10 000" affiché comme reste à payer.

### 2quater. Les cinq indicateurs financiers distincts (A à E)

`summarize()` et les fonctions correspondantes exposent cinq indicateurs **jamais combinés en un seul chiffre ambigu** :

| | Indicateur | Portée | Fonction |
|---|---|---|---|
| A | **Profit net estimé (projection)** | Commandes actives (ni refusées/retournées/annulées) — hypothèse que tout sera payé. **Jamais** présenté comme de l'argent déjà en main. | `expectedProfit()` |
| B | **Marge réalisée sur ventes livrées** | Commandes **livrées uniquement**, montant total de la vente (indépendant de ce qui a déjà été réellement encaissé — ça, c'est l'indicateur C). | `realizedSalesMargin()` |
| C | **Flux de trésorerie réel** | Uniquement les transactions (paiements/remboursements) et dépenses réellement enregistrées, **à leur propre date** — jamais déduit du statut ou du total d'une commande. Distingue explicitement reçu / remboursé / dépenses / net. | `actualCashFlow()`, `cashCollectedInRange()` |
| D | **Pertes liées aux échecs de livraison** | Coûts opérationnels engagés + coût des marchandises **confirmé** perdu sur les commandes refusées/retournées. N'inclut **jamais** le coût d'un produit dont le devenir n'a pas encore été précisé par le vendeur (voir section 4) — ce cas est compté à part comme "à clarifier", jamais deviné. | `deliveryLossDetail()`, `totalDeliveryLosses()` |
| E | **Valeur de stock récupéré** | Coût des marchandises des commandes refusées/retournées **confirmées revendables** — une valeur de stock indicative, pas une perte. | `recoveredInventoryValue()` |

### 2bis. Coûts "effectivement engagés" (depuis le 2026-12-04)

Le profit réellement réalisé ne déduit les frais opérationnels (emballage, livraison, publicité, autres) que si des preuves raisonnables montrent qu'ils ont vraiment été dépensés : la commande a atteint au moins le statut "En préparation" (préparation, expédition, en cours de livraison, livrée, refusée, retournée), **ou** une date d'expédition est renseignée (preuve concrète, même si la commande a ensuite été annulée en cours de route). Avant ce stade (nouvelle, en attente de confirmation, confirmée, ou annulée sans jamais avoir été expédiée), ces frais sont considérés comme non engagés et ne sont pas déduits — seul le coût des marchandises (capital déjà immobilisé à l'achat du stock) reste toujours déduit.

```
coûtsEngagés(commande) = coûtsCommande(commande) si statutEngagé OU dateExpédition renseignée, sinon 0
profitRéalisé = encaissé net − coût des marchandises − coûtsEngagés
```

Fonctions : `costsAreEngaged()`, `engagedOrderCosts()` dans `src/domain/profitability.ts`.

## 3. Historique des transactions

Une commande n'a plus un simple "montant encaissé" modifiable librement : elle a une **liste d'opérations** (`Transaction[]`), chacune avec :

| Champ | Description |
|---|---|
| `id` | identifiant unique |
| `type` | `advance` (avance), `payment` (paiement complémentaire), `full_payment` (paiement intégral), `partial_refund` (remboursement partiel), `full_refund` (remboursement total) |
| `amount` | toujours positif — le sens (encaissement ou remboursement) est déterminé par `type`, jamais par le signe |
| `date`, `method`, `reference` | métadonnées de l'opération |
| `voidedAt` | `null` si active, sinon la date à laquelle elle a été annulée (voir 3bis) |
| `voidReason` | motif de l'annulation — chaîne vide tant que `voidedAt` est `null` |

Le montant net encaissé (`collected()`) est **toujours** recalculé à partir de cette liste, en ignorant les opérations annulées (voir 3bis) :
```
net = Σ montants des opérations d'encaissement actives − Σ montants des remboursements actifs
```
Il n'existe nulle part ailleurs dans le code un champ "montant encaissé" stocké indépendamment — toute l'application lit cette valeur via `collected()`.

## 3bis. Historique append-only : corriger n'efface jamais (depuis le schéma Dexie v6)

Une opération saisie par erreur n'est **jamais supprimée** du tableau `transactions`. La corriger consiste à l'**annuler** :

```
voidTransaction(commandeId, transactionId, motif)
```

Ceci marque la transaction `voidedAt: maintenant, voidReason: motif` — son `amount`, sa `date`, sa `method` et sa `reference` d'origine restent **exactement** tels qu'enregistrés au départ, pour toujours consultables dans l'historique. `netCollected()`/`totalPaid()`/`totalRefunded()` excluent automatiquement toute transaction annulée de leurs totaux.

**Règle de sécurité :** annuler un paiement est refusé si un remboursement déjà enregistré en dépendait (cela rendrait le montant net encaissé négatif) — `validateVoid()` dans `src/domain/transactions.ts` l'empêche, exactement comme `validateTransaction()` empêche un remboursement impossible dès sa création. Annuler une opération déjà annulée (double annulation) est également refusé.

Les sauvegardes exportées avant l'introduction de ce champ (versions antérieures) sont automatiquement complétées avec `voidedAt: null` lors de leur restauration — aucune transaction existante n'est jamais réinterprétée comme annulée par erreur. Voir `src/db/schema.ts` (migration Dexie v6) et `src/domain/backup.ts` (`migrateLegacyOrderTransactions`).

## 4. Retours et refus : la perte n'est jamais automatique

Quand une commande est refusée ou retournée, `returnRecovery` précise ce qui est arrivé au produit :

| Valeur | Signification | Effet sur la perte |
|---|---|---|
| `resellable` | Produit récupéré, revendable | Le coût du produit **n'est pas** compté comme perdu — compté comme stock récupéré (indicateur E) |
| `damaged` | Produit récupéré mais endommagé | Le coût du produit est perdu |
| `lost` | Produit perdu | Le coût du produit est perdu |
| `not_returned` | Produit jamais récupéré | Le coût du produit est perdu |
| `null` (non précisé) | Pas encore renseigné par le vendeur | Voir ci-dessous : deux traitements différents selon l'endroit |

**Deux calculs coexistent délibérément pour le cas "non précisé" :**

- `deliveryLoss()` (affiché sur la fiche d'**une** commande) garde, par prudence, l'hypothèse que le coût est perdu tant que rien n'est précisé — c'est un avertissement visible au vendeur, pas une affirmation comptable définitive, et l'interface l'invite activement à préciser le devenir du produit.
- `deliveryLossDetail()` / `totalDeliveryLosses()` (utilisés pour l'indicateur D agrégé du tableau de bord) **ne devinent jamais** : tant que `returnRecovery` est `null`, le coût du produit n'est compté ni comme perdu ni comme récupéré — seuls les frais opérationnels réellement engagés (livraison, emballage...) sont comptés comme perte certaine, et le nombre de commandes "à clarifier" est affiché séparément pour inciter le vendeur à trancher.

Formule de `deliveryLoss()` (fiche d'une commande) :
```
perte = (coût des marchandises, sauf si "resellable") + dépenses de la commande − montant encaissé net
```

Formule de `deliveryLossDetail()` (indicateur D agrégé) :
```
coûtsEngagésSûrs = max(0, dépenses de la commande − montant encaissé net)
si returnRecovery == null  → perte confirmée = coûtsEngagésSûrs seulement ; "à clarifier" = vrai
si returnRecovery == "resellable" → perte confirmée = coûtsEngagésSûrs seulement (coût du produit récupéré, indicateur E)
sinon (damaged/lost/not_returned) → perte confirmée = coûtsEngagésSûrs + coût des marchandises
```

## 5. Devise figée par commande

Chaque commande enregistre `currencyCode` **au moment de sa création**, indépendamment du réglage global actuel. **Changer la devise dans Réglages n'affecte jamais l'affichage des commandes déjà créées.**

Le tableau de bord et les statistiques n'additionnent que les commandes dont la devise correspond à la devise actuellement configurée (`splitByCurrency()`), et affichent clairement le nombre de commandes exclues s'il y en a — jamais de somme entre devises différentes (aucune conversion de change n'est disponible hors ligne).

## 5bis. Validation des transactions

Toute transaction passe par `validateTransaction()` (`src/domain/transactions.ts`) avant d'être enregistrée :
- le montant doit être un nombre fini strictement positif (les remboursements sont distingués par leur `type`, jamais par un montant négatif) ;
- un remboursement (partiel ou total) ne peut jamais dépasser le montant net déjà encaissé à cet instant, en tenant compte des remboursements précédents.

Cette validation s'applique à la fois dans le formulaire (retour immédiat à l'utilisateur) et dans `src/db/ordersRepo.ts` (`addTransaction`), qui rejette toute opération invalide même si elle ne passe pas par l'interface.

## 6. Statistiques

- **Taux de livraison réussie / refus / annulation** : calculés uniquement sur les commandes ayant atteint un statut final (livrée, refusée, retournée, annulée). Les commandes encore en cours (nouvelle, en attente, confirmée, en préparation, expédiée, en cours de livraison) sont exclues du dénominateur — sinon elles diluent artificiellement les taux sans être ni un succès ni un échec.
- **Rentabilité par zone et par produit** (`statistics.ts`) : chaque groupe (ville ou produit) expose **trois chiffres distincts**, jamais confondus :
  - `grossMargin` : marge brute pure (prix de vente − coût), ignore tous les frais opérationnels.
  - `profit` : marge nette **estimée** (projection incluant les commandes encore en attente, frais alloués au prorata du chiffre d'affaires de chaque commande/ligne).
  - `realizedMargin` : marge calculée **uniquement** sur les commandes livrées. Vaut **`null`** (jamais 0) quand aucune commande du groupe n'a encore été livrée — l'interface affiche alors "Données insuffisantes" plutôt que d'inventer un chiffre.
  - Un produit ou une ville n'est jamais déclaré "le plus rentable" sur la seule base du prix de vente moins le coût d'achat (marge brute) : le classement affiché utilise `profit` (net, frais inclus).
  - **Répartition exacte des frais partagés entre plusieurs lignes d'une même commande** : quand une commande a plusieurs produits, ses frais de livraison/emballage/pub sont répartis entre eux au prorata du chiffre d'affaires de chaque ligne, via `dinero.js` (`allocate()`, méthode du plus grand reste) plutôt qu'un simple `Math.round()` par ligne — un arrondi naïf peut faire dériver la somme des parts par rapport au coût réel (ex. répartir 100 en trois tiers égaux donne 33+33+33=99 avec un arrondi naïf, contre 34+33+33=100 avec `allocate()`). Les parts allouées correspondent donc **toujours exactement** au coût réel de la commande, sans jamais perdre ni ajouter une unité.
- **Panier moyen** : total à payer moyen sur les commandes non annulées.
- **Coût moyen d'un échec** : moyenne de `deliveryLoss()` sur les commandes refusées/retournées.
- Si aucune commande résolue n'existe encore sur la période, l'interface affiche explicitement qu'aucune donnée n'est disponible plutôt que d'afficher un taux à 0 % trompeur.

## 6bis. Quelle date pour quelle statistique (depuis le 2026-12-04, correction d'audit critique)

Trois catégories de dates ne sont **jamais mélangées** :

| Statistique | Date utilisée |
|---|---|
| Nombre de commandes, chiffre d'affaires prévisionnel/livré, comptage par statut | `order.createdAt` (date de création de la commande) |
| Argent reçu / remboursé, flux de trésorerie, graphique "encaissé par jour" | `transaction.date` (date propre de **chaque** transaction) |
| Dépenses générales | `expense.date` (date propre de **chaque** dépense) |

Exemple concret : une commande créée le 2 décembre avec un premier paiement le 2 décembre et un paiement complémentaire le 4 décembre fait apparaître le paiement du 4 décembre dans les statistiques du 4 décembre — jamais regroupé avec celles du 2 décembre sous prétexte que c'est la même commande. Voir `cashCollectedInRange()` et `buildDailySeries()` dans `src/domain/dashboardSeries.ts`/`profitability.ts`, qui parcourent **toutes** les commandes (pas seulement celles créées dans la période demandée) pour ne jamais rater un paiement tombant dans la période même si sa commande est plus ancienne.

## 6ter. Analyse des montants saisis (devises)

Toute saisie d'un montant (prix, coût, frais...) passe par `parseCurrencyInput()` (`src/domain/currencyParser.ts`), qui gère correctement : les espaces de tous types (normal, insécable, insécable fine) comme séparateurs de milliers, les séparateurs `.`/`,` répétés comme regroupement de milliers, et la distinction séparateur décimal/séparateur de milliers selon le nombre de décimales réellement supporté par la devise (0 pour FCFA/GNF, 2 pour EUR/USD, 3 pour TND). Une saisie ambiguë ou invalide est **rejetée avec un message explicite** (`validateAmountInput()`), jamais silencieusement convertie en 0.

## 7. Ce que ce moteur ne fait PAS (hors périmètre actuel)

- Pas de conversion de change entre devises.
- Pas de suivi des charges fixes de l'activité (loyer, salaires) — uniquement les dépenses *par commande*.
- Pas de gestion de stock réelle (entrées/sorties automatiques) — voir `AUDIT.md` point A11.
