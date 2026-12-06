# AUDIT.md — Commande Sûre

Audit réalisé par lecture directe du code source (pas par supposition). Chaque point ci-dessous a été vérifié dans les fichiers cités avant d'être listé comme "confirmé". Date : 2026-12-04.

Légende de gravité : 🔴 Critique · 🟠 Élevée · 🟡 Moyenne · ⚪ Faible

**Mise à jour du 2026-12-04 (même session) : statut après la Phase 2-4 (refonte du moteur financier).** Chaque point porte maintenant une case à cocher. Voir `CHANGELOG.md` pour le détail des changements et `TEST_REPORT.md` pour la preuve par les tests.

**Mise à jour du 2026-12-04 (contre-audit demandé par l'utilisateur) : 5 nouveaux problèmes confirmés par du code ET par des tests exécutés, tous corrigés dans la foulée.** Voir section 6.

---

## 1. Problèmes CONFIRMÉS

### ✅ 🔴 A1 — Changer la devise corrompt silencieusement l'affichage des anciennes commandes — CORRIGÉ

**Fichiers :** `src/domain/money.ts` (`formatMoney`), `src/domain/types.ts` (`Order` n'a pas de `currencyCode` propre), `src/features/settings/SettingsPage.tsx`.

Les montants sont stockés en entiers (plus petite unité de la devise), mais `formatMoney()` utilise toujours `settings.currencyCode` (la devise **actuelle**, globale) pour afficher **n'importe quelle** commande, même ancienne. Si un vendeur passe de XOF (0 décimale) à EUR (2 décimales), un montant stocké `12000` (= 12 000 FCFA) s'affichera soudain comme `120,00 €` — une réinterprétation silencieuse et fausse de la valeur, pas juste une absence de conversion.

L'avertissement actuel dans Réglages ("changer la devise ne convertit pas les montants déjà enregistrés") est donc **insuffisant** : il laisse croire que les montants restent corrects dans l'ancienne devise, alors qu'ils s'affichent dans la nouvelle avec un facteur d'échelle faux.

**Recommandation :** stocker `currencyCode` sur chaque commande au moment de sa création (snapshot), et utiliser cette valeur — pas `settings.currencyCode` — pour formater les montants de cette commande partout dans l'app.

### ✅ 🔴 A2 — Aucun historique de transactions ; remboursements inexistants — CORRIGÉ

**Fichiers :** `src/domain/types.ts` (`Order.amountCollected`), `src/db/ordersRepo.ts`, `src/features/orders/OrderFormPage.tsx`, `src/features/orders/OrderDetailPage.tsx`.

`amountCollected` est un simple nombre cumulatif modifiable librement. Il est impossible de représenter :
- plusieurs encaissements successifs (avance puis solde),
- un remboursement partiel ou total,
- le moyen de paiement ou la date de chaque opération,
- une référence de paiement.

Conséquence directe : un remboursement ne peut pas être enregistré correctement aujourd'hui (on ne peut que baisser arbitrairement `amountCollected`, ce qui efface l'historique de ce qui a réellement été perçu puis rendu).

**Recommandation :** remplacer `amountCollected` par une liste de transactions (`Transaction[]`) avec `id`, `type` (avance / paiement complémentaire / paiement intégral / remboursement partiel / remboursement total), `amount`, `date`, `method`, `reference?`. Les soldes (encaissé net, reste à payer) se calculent à partir de cette liste. Migration nécessaire pour les commandes existantes (convertir `amountCollected` en une transaction unique de type "paiement").

### ✅ 🔴 A3 — Pas de distinction entre frais de livraison facturés au client et frais payés au livreur — CORRIGÉ

**Fichiers :** `src/domain/types.ts`, `src/domain/profitability.ts`, `src/features/orders/OrderFormPage.tsx`.

`deliveryCost` est traité uniquement comme une **dépense** (soustraite du profit). Rien ne représente ce que le client paie réellement pour la livraison. `itemsTotal()` (le "total commande" affiché) ignore totalement les frais de livraison — si un vendeur facture la livraison au client, ce montant n'apparaît nulle part dans le total ni dans l'encaissement attendu.

**Recommandation :** ajouter `deliveryFeeCharged` (facturé au client, fait partie du total à encaisser) séparé de `deliveryCost` (coût réel payé au livreur, une dépense). Les deux doivent être pris en compte distinctement dans toutes les formules.

### ✅ 🔴 A4 — La sauvegarde JSON n'inclut pas la table `counters` — CORRIGÉ

**Fichiers :** `src/domain/backup.ts`, `src/features/backup/BackupPage.tsx`.

`BackupFile` contient `settings`, `customers`, `products`, `orders` — mais pas `counters` (compteur utilisé pour générer les numéros de commande séquentiels). Après une restauration, le compteur repart de zéro : la prochaine commande créée peut recevoir un numéro déjà utilisé par une commande restaurée (doublon de numéro de commande).

**Recommandation :** inclure `counters` dans la sauvegarde et la restauration.

---

### ✅ 🟠 A5 — "Zones les plus rentables" est trié par chiffre d'affaires, pas par bénéfice — CORRIGÉ

**Fichiers :** `src/domain/statistics.ts`, fonction `areaProfitability` (ligne ~52 : `.sort((a, b) => b.revenue - a.revenue)`).

Le libellé affiché dans l'interface (`StatsPage.tsx`) est **"Zones les plus rentables"**, mais le tri réel se fait sur `revenue`, pas sur `profit`. Une zone à fort volume de vente mais à faible marge (ou même déficitaire) peut apparaître en tête alors qu'elle n'est pas la plus rentable. C'est exactement l'écart mentionné dans la mission : un indicateur "rentabilité" doit être calculé sur le bénéfice.

**Recommandation :** trier par `profit` descendant (le champ existe déjà dans l'objet retourné, juste mal utilisé pour le tri).

### ✅ 🟠 A6 — `deliveryLoss()` suppose que 100 % du coût du produit est perdu en cas de refus/retour — CORRIGÉ

**Fichiers :** `src/domain/profitability.ts`, fonction `deliveryLoss`.

```
if (refusé ou retourné) perte = coûtMarchandises + fraisCommande - montantEncaissé
```

Aucune distinction entre : produit récupéré et revendable, produit récupéré endommagé, produit perdu, produit non récupéré. Un retour où le produit est intact et revendable ne devrait pas compter comme une perte totale du coût d'achat.

**Recommandation :** ajouter un champ de résultat de retour (`recovered: 'resellable' | 'damaged' | 'lost' | 'not_returned'`) et ajuster la formule de perte selon ce statut.

### ✅ 🟠 A7 — Les taux de réussite/refus/annulation sont dilués par les commandes encore en cours — CORRIGÉ

**Fichiers :** `src/domain/statistics.ts`, fonction `computeRates`.

Le dénominateur est `orders.length` — **toutes** les commandes, y compris celles encore "Nouvelle", "En attente de confirmation", "Confirmée", "En préparation", "Expédiée", "En cours de livraison" (ni succès ni échec pour l'instant). Un magasin avec beaucoup de commandes en cours verra ses taux de réussite et de refus artificiellement bas, sans que ce soit un reflet fidèle de sa performance réelle.

**Recommandation :** calculer les taux sur les commandes **résolues** (livrée / refusée / retournée / annulée), pas sur toutes les commandes. Afficher aussi le nombre de commandes encore en cours, séparément.

### ✅ 🟠 A8 — Le tableau de bord ne compte pas toutes les commandes dans ses catégories de statut — CORRIGÉ

**Fichiers :** `src/features/dashboard/DashboardPage.tsx`.

Les compteurs affichés sont : En attente (new + awaiting_confirmation), Confirmées (confirmed + preparing), Livrées, Refusées, Retournées. **Les commandes "Expédiée" (shipped), "En cours de livraison" (in_transit) et "Annulée" (cancelled) ne sont comptées nulle part.** Le total affiché (nombre total de commandes) ne correspond donc pas à la somme des catégories visibles — ce qui est exactement le genre d'incohérence "illogique" à éviter.

**Recommandation :** ajouter ces statuts à une catégorie existante ou créer une catégorie "En livraison" et une catégorie/affichage distinct pour les annulées.

### ✅ 🟠 A9 — Aucun verrouillage automatique en arrière-plan — CORRIGÉ

**Fichiers :** `src/store/authStore.ts`.

La fonction `lock()` existe mais **n'est appelée nulle part** dans le code (vérifié par recherche globale). Une fois déverrouillé, l'état reste actif indéfiniment en mémoire — y compris après avoir mis l'app en arrière-plan — jusqu'à ce que le processus soit entièrement relancé (fermeture forcée). Sur un téléphone, mettre l'app en arrière-plan (bouton Accueil) ne force généralement pas un rechargement complet : quelqu'un reprenant le téléphone verrait l'app déjà déverrouillée.

**Recommandation :** écouter les événements de cycle de vie de l'app (plugin Capacitor `App`, événement `appStateChange`) et appeler `lock()` au passage en arrière-plan.

### ✅ 🟠 A10 — Numéros WhatsApp non validés ni normalisés avec indicatif pays — CORRIGÉ

**Fichiers :** `src/domain/whatsapp.ts`, fonction `normalizePhoneForWhatsApp`.

La fonction se contente de retirer tous les caractères non numériques. Si un vendeur saisit un numéro local sans indicatif pays (ex. `771234567` pour un numéro sénégalais, au lieu de `221771234567`), le lien `wa.me` généré pointe vers un numéro invalide ou vers un autre pays. Aucune validation de longueur/format n'est faite.

**Recommandation :** ajouter un champ "indicatif pays" dans les réglages (ou par client), et valider la longueur minimale du numéro avant de construire le lien. Toujours garder la génération manuelle du message (déjà le cas, pas d'automatisation WhatsApp — conforme à la règle de ne jamais simuler une détection automatique des réponses).

### ⏳ 🟠 A11 — Le "stock" produit est purement déclaratif — NON RÉSOLU (décision produit en attente, voir section 4)

**Fichiers :** `src/domain/types.ts` (`Product.quantity`), `src/db/productsRepo.ts`, `src/features/orders/OrderFormPage.tsx`.

Vérifié par recherche exhaustive : `quantity` n'est **jamais** lu ni modifié automatiquement lors de la création, modification, annulation ou retour d'une commande. C'est un champ texte libre resaisi manuellement par le vendeur, pas un système de stock.

**Recommandation (décision produit à trancher, voir section 3) :** soit implémenter un vrai mouvement de stock (entrées/sorties/réservations/retours/historique), soit renommer clairly l'interface pour ne pas laisser croire à un suivi automatique ("Quantité en boutique (indicative)").

### ✅ 🟠 A12 — Suppression physique des clients : références orphelines — CORRIGÉ

**Fichiers :** `src/db/customersRepo.ts` (`deleteCustomer`), `src/features/customers/CustomerDetailPage.tsx`.

`deleteCustomer()` fait un `db.customers.delete(id)` définitif. Les commandes existantes gardent un `customerId` qui ne correspond plus à rien. La page de détail client affiche silencieusement une page blanche (`if (!customer) return null`) si on y accède via un lien devenu invalide. L'historique des commandes de ce client (via `customerSnapshot`, qui lui est préservé) reste cependant visible dans la liste des commandes — seule la fiche client dédiée est cassée.

**Recommandation :** remplacer la suppression par un archivage (`archived: boolean` sur `Customer`), masquer les clients archivés des listes/recherches par défaut sans casser les références.

### ✅ 🟠 A13 — Aucune limitation des tentatives de code PIN — CORRIGÉ

**Fichiers :** `src/features/auth/PinEntry.tsx`.

Déjà documenté comme limitation connue depuis la session 1 ; confirmé toujours présent. Un code erroné affiche juste "Code incorrect", sans compteur ni verrouillage temporaire après plusieurs échecs.

### ⏳ 🟠 A14 — Seul un APK de débogage a été produit — NON RÉSOLU (prévu en fin de mission, avant commercialisation)

**Fichiers :** configuration de build Android (`android/`).

Toutes les builds réalisées jusqu'ici utilisent `assembleDebug` (signature automatique avec la clé de debug Gradle). Aucun keystore de production n'a été généré, aucun `assembleRelease` signé n'a été produit. Un APK debug ne doit pas être distribué comme version commerciale.

---

### ✅ 🟡 A15 — Aucune sauvegarde de sécurité proposée avant une restauration — CORRIGÉ

**Fichiers :** `src/features/backup/BackupPage.tsx`.

La restauration demande une confirmation ("cette action remplacera toutes les données actuelles") mais n'offre pas de télécharger automatiquement un filet de sécurité des données actuelles avant d'écraser.

### ✅ 🟡 A16 — Validation du fichier de sauvegarde superficielle — CORRIGÉ

**Fichiers :** `src/domain/backup.ts`, fonction `isValidBackupFile`.

Vérifie la présence et le type des clés de premier niveau (tableaux, version) mais ne valide pas la forme de chaque commande/client/produit à l'intérieur. Un fichier corrompu avec une structure de premier niveau correcte mais des objets internes invalides provoquerait des erreurs silencieuses ou des plantages lors de l'utilisation ultérieure des données restaurées.

### ✅ 🟡 A17 — Petite duplication de calcul métier — CORRIGÉ

**Fichiers :** `src/features/orders/OrderDetailPage.tsx` ligne ~135.

`item.unitSellingPrice * item.quantity` est recalculé directement dans le composant au lieu d'appeler une fonction partagée du moteur financier (qui n'existe pas encore pour le total d'une ligne individuelle).

### ⏳ 🟡 A18 — `android:allowBackup="true"` dans le manifeste Android — DÉCISION PRODUIT EN ATTENTE (non modifié)

**Fichiers :** `android/app/src/main/AndroidManifest.xml`.

Valeur par défaut du gabarit Capacitor. Les données de l'app (non chiffrées) peuvent être incluses dans la sauvegarde cloud automatique d'Android. Ce n'est pas un bug en soi (beaucoup d'apps l'activent pour éviter la perte de données lors d'un changement de téléphone) mais c'est un compromis produit à trancher explicitement plutôt qu'à laisser par défaut sans y penser.

### ⏳ 🟡 A19 — Aucune option de chiffrement des sauvegardes — NON RÉSOLU

**Fichiers :** `src/features/backup/BackupPage.tsx`, `src/domain/pin.ts`.

Le code PIN protège seulement l'interface (déjà documenté honnêtement, aucune fausse promesse de chiffrement trouvée dans les textes de l'app). Mais aucune option de chiffrement des fichiers de sauvegarde exportés n'existe — ils sont du JSON en clair.

---

### ⚪ A20 — Numérotation de commande non strictement atomique — ACCEPTÉ TEL QUEL (gravité négligeable)

**Fichiers :** `src/db/ordersRepo.ts`, `src/db/schema.ts` (`nextOrderNumber`).

L'incrémentation du compteur et la création de la commande sont deux opérations séparées (pas dans une seule transaction). Un plantage entre les deux laisserait un trou dans la numérotation — sans gravité fonctionnelle (les numéros restent uniques et croissants, juste non strictement consécutifs).

### ⚪ A21 — Orientation portrait dans le manifeste PWA — ACCEPTÉ TEL QUEL (n'affecte pas l'APK natif)

**Fichiers :** `vite.config.ts`.

`orientation: 'portrait'` dans le manifeste PWA web. N'affecte **pas** l'APK natif (`AndroidManifest.xml` ne contient aucun verrou d'orientation sur l'activité — vérifié). Affecte seulement une éventuelle installation PWA via navigateur. Gravité très faible : l'interface entière est conçue pour mobile portrait, un mode paysage non adapté serait pire.

---

## 2. Problèmes mentionnés dans la mission mais NON CONFIRMÉS dans le code actuel

- **Usage de `any` injustifié :** recherche exhaustive effectuée (`grep` sur tout `src/`) — aucun `any` trouvé en dehors des tests. Non confirmé.
- **Fonctionnalités simulées / boutons décoratifs sans action réelle :** aucun trouvé. Chaque bouton visible déclenche une action réelle vérifiable dans le code.
- **Double déduction de stock lors de la modification d'une commande :** impossible à confirmer car **aucune déduction de stock n'existe du tout actuellement** (voir A11) — le risque de double déduction n'existe donc pas encore, mais existera dès qu'un vrai système de stock sera implémenté (à prévoir dès la conception).
- **Dépenses opérationnelles générales (loyer, salaires, etc.) :** non implémentées. Ce n'était pas prévu dans le périmètre validé avec vous jusqu'ici (l'app suit les dépenses *par commande*, pas les charges fixes de l'activité). Je ne l'ai pas traité comme un "bug" mais comme une fonctionnalité potentiellement nouvelle — à confirmer si vous la voulez avant de l'ajouter.

## 3. Problèmes supplémentaires découverts, déjà corrigés lors d'une session précédente (pour mémoire, pas d'action requise)

- Bouton flottant qui chevauchait le titre du graphique du tableau de bord + redondance avec la grille d'actions rapides → supprimé.
- Source de commande affichée en minuscule brute ("whatsapp") → corrigé à la source (valeurs par défaut capitalisées).
- Contraste insuffisant de la carte "profit" en mode sombre → corrigé (dégradé émeraude).
- Filtres en pastilles affichant des statuts sans aucune commande → filtrés pour n'afficher que les statuts réellement présents.
- Champ photo produit utilisant le bouton natif non stylé du navigateur → remplacé par un composant cohérent avec le design.

## 4. Priorisation recommandée

Les points A1 à A4 (🔴 critiques) touchent tous le même sujet : **le modèle de données des commandes doit évoluer** pour supporter un historique de transactions, une devise figée par commande, et une séparation frais-facturés/frais-payés. Je recommande de les traiter **ensemble, dans une seule migration de schéma** (Phase 2), plutôt qu'un par un, pour éviter deux migrations successives.

Les points A5, A7, A8 (statistiques/tableau de bord) découlent directement du moteur financier — ils seront corrigés juste après (Phase 3/4), une fois les nouvelles données disponibles.

Les points de sécurité (A9, A13, A18, A19) et le stock (A11) sont indépendants et peuvent être traités en parallèle ou après, selon vos priorités.

A14 (APK Release signé) est la dernière étape avant toute commercialisation réelle.

---

## 5. Bilan après implémentation (même session)

17 des 21 points confirmés sont corrigés et couverts par des tests automatisés réels (voir `TEST_REPORT.md`). Les 4 points non résolus sont :
- **A11** (stock réel) — décision produit à prendre : implémenter un vrai suivi de stock ou clarifier l'interface actuelle comme purement indicative.
- **A14** (APK Release signé) — dernière étape avant commercialisation, pas encore faite.
- **A18** (`allowBackup`) — compromis produit à trancher explicitement, pas modifié unilatéralement.
- **A19** (chiffrement des sauvegardes) — fonctionnalité non implémentée, à prioriser si besoin.

**Prochaine étape proposée :** Phase 5 (stock/clients/livraisons — reste le sujet du stock à trancher) puis Phase 7/8 (sécurité approfondie si besoin, préparation de l'APK Release signé).

---

## 6. Contre-audit du 2026-12-04 — 5 points signalés par l'utilisateur, tous confirmés et corrigés

Chaque point a été reproduit par un test exécuté AVANT correction (pour prouver que le problème existait réellement), puis vérifié par un test qui passe APRÈS correction.

### ✅ 🔴 B1 — "Profit réellement encaissé" ignorait le statut réel de livraison — CORRIGÉ
**Fichier :** `src/domain/profitability.ts` (`realizedProfit`).
Preuve avant correction : une commande **annulée** jamais expédiée (avance 5000, coût produit 4000, livraison 1000 + emballage 500 jamais dépensés) affichait "profit réellement encaissé = -500", traitant des frais jamais engagés comme dépensés. Une commande "Nouvelle" et une commande "Livrée" donnaient un résultat identique.
**Correction :** nouvelles fonctions `costsAreEngaged()` / `engagedOrderCosts()` — les frais opérationnels (emballage, livraison, pub, autres) ne sont déduits que si la commande a atteint au moins "En préparation", ou si une date d'expédition existe (preuve concrète d'engagement, même si annulée après coup). Le coût des marchandises reste toujours déduit (capital immobilisé dès l'achat du stock, indépendant du sort de cette commande précise).
**Tests :** `src/domain/profitability.test.ts`, bloc "realized profit respects the real delivery status..." (5 tests).

### ✅ 🟠 B2 — Rentabilité par produit/ville n'intégrait pas les coûts opérationnels — CORRIGÉ
**Fichier :** `src/domain/statistics.ts` (`productProfitability`, `areaProfitability`).
**Correction :** 
- Par ville : utilise maintenant `estimatedNetProfit()` (profit complet, frais inclus) au lieu de `total - coût des marchandises` seul.
- Par produit : allocation proportionnelle des frais de commande (engagés uniquement, via `engagedOrderCosts`) entre les lignes de produits, au prorata de leur part du chiffre d'affaires de la commande. Étiqueté "Estimation" dans l'interface (`StatsPage.tsx`) car c'est une répartition, pas une mesure directe.
**Tests :** `src/domain/statistics.test.ts`, 3 nouveaux tests dont un qui vérifie l'allocation 80/20 exacte entre deux produits d'une même commande.

### ✅ 🟠 B3 — Aucune validation des transactions — CORRIGÉ
**Fichiers :** `src/domain/transactions.ts` (nouvelle fonction `validateTransaction`), `src/db/ordersRepo.ts` (`addTransaction`), `src/features/orders/TransactionPanel.tsx`.
Preuve avant correction : un remboursement de 50 000 sur une avance de 5 000 était accepté sans erreur (solde net -45 000). Un montant négatif passé directement à la couche domaine n'était filtré nulle part.
**Correction :** validation centralisée dans le domaine (montant fini et > 0 ; un remboursement ne peut jamais dépasser le montant net déjà encaissé, en tenant compte des remboursements précédents). Appliquée à la fois dans le formulaire (retour immédiat) et dans le repository (défense en profondeur contre tout futur appel direct).
**Tests :** `src/domain/transactions.test.ts` (9 tests).

### ✅ 🔴 B4 — Les sauvegardes JSON version 1 (antérieures à cette session) étaient rejetées, pas migrées — CORRIGÉ
**Fichier :** `src/domain/backup.ts`.
Preuve avant correction : un fichier exporté avant l'introduction du format v2 (sans `transactions`, sans `counters`) était rejeté avec "fichier invalide" — une vraie régression pour quiconque avait une sauvegarde de session précédente.
**Correction :** nouvelle fonction `migrateLegacyBackup()` qui détecte un fichier v1 et le convertit (même logique que la migration Dexie : `amountCollected` → transaction initiale, devise reprise des réglages du fichier, compteur reconstruit à partir du numéro de commande maximum trouvé). `parseBackupFile()` essaie d'abord le format actuel, puis cette migration, avant que `BackupPage.tsx` ne propose la restauration.
**Tests :** `src/domain/backup.test.ts`, bloc "migrateLegacyBackup" (6 tests), y compris la reconstruction exacte du compteur et la validation du résultat migré par le validateur strict v2.

### ✅ ⚪ B5 — Manifeste PWA déclaré en anglais — CORRIGÉ
**Fichier :** `vite.config.ts`.
Preuve avant correction : le build réel produisait `"lang":"en"` dans `dist/manifest.webmanifest` (valeur par défaut de vite-plugin-pwa en l'absence de déclaration explicite), alors que toute l'application est en français.
**Correction :** ajout de `lang: 'fr'` et `dir: 'ltr'` à la configuration du manifeste. Vérifié en reconstruisant et en inspectant le fichier généré : `"lang":"fr"` confirmé.
**Orientation :** examinée, conservée en `portrait` — l'interface entière est conçue pour mobile portrait uniquement (pas de mise en page adaptée au paysage/tablette), verrouiller l'orientation évite une expérience cassée plutôt que d'en créer une.

**Bilan du contre-audit :** 97/97 tests passent (23 nouveaux), `tsc --noEmit` propre, build de production vérifié avec inspection manuelle du manifeste généré. L'APK n'a **pas** été reconstruit dans cette passe (la chaîne d'outils Android, installée hors du dossier du projet, ne survit pas entre les sessions de cet environnement et n'a pas été réinstallée cette fois — à refaire avant un prochain test sur téléphone).

---

## 7. Audit "CRITICAL FIXES AND QUALITY IMPROVEMENTS" (2026-12-04, mission dédiée)

Mission corrective explicite (12 priorités), avec interdiction de refonte complète et exigence d'audit avant toute modification. Chaque point ci-dessous a été confirmé par lecture du code, reproduit par un test qui échoue, puis corrigé.

### ✅ 🔴 C1 — Reste à payer faux sur une commande refusée/retournée/annulée
**Fichier :** `src/domain/profitability.ts` (`outstandingAmount`). **Cause racine :** la fonction calculait `total − encaissé` sans jamais regarder le statut de livraison. **Correction :** retourne 0 pour `refused`/`returned`/`cancelled` (nouveau `CLOSED_NO_DEBT_STATUSES`). **Tests :** `financialAuditScenarios.test.ts` (scénario 1.1 reproduit avec les montants exacts de la mission), `profitability.test.ts`.

### ✅ 🟠 C2 — Reste à payer pouvant devenir négatif (trop-perçu non géré)
**Même fichier.** **Correction :** `Math.max(0, ...)` + nouvelle fonction `overpaymentAmount()` qui rend le trop-perçu visible séparément. **Tests :** scénario 1.5 de la mission reproduit exactement (50000/60000 → 0 restant dû, 10000 de trop-perçu).

### ✅ 🟠 C3 — Indicateurs financiers combinés en un seul chiffre ambigu
**Fichiers :** `src/domain/profitability.ts` (`expectedProfit`, `realizedSalesMargin`, `actualCashFlow`, `deliveryLossDetail`/`totalDeliveryLosses`, `recoveredInventoryValue`), `DashboardPage.tsx`. **Cause racine :** une seule carte "Profit réellement encaissé" mélangeait projection et encaissement réel. **Correction :** cinq indicateurs A-E séparés, chacun avec sa propre portée documentée dans `FINANCIAL_RULES.md`. **Tests :** `financialAuditScenarios.test.ts`, `profitability.test.ts` (18 nouveaux cas).

### ✅ 🟡 C4 — Rentabilité produit/ville sans distinction marge brute/estimée/réelle
**Fichier :** `src/domain/statistics.ts`. **Correction :** `grossMargin`/`profit`/`realizedMargin` distincts, `realizedMargin` vaut `null` ("données insuffisantes") tant qu'aucune commande du groupe n'est livrée, au lieu d'un 0 trompeur. **Tests :** `statistics.test.ts` (5 nouveaux cas).

### ✅ 🔴 C5 — Statistiques de trésorerie basées sur la date de création de la commande
**Fichier :** `src/domain/dashboardSeries.ts`. **Preuve avant correction :** un paiement fait le 4 décembre sur une commande créée le 2 décembre apparaissait dans les statistiques du 2 décembre. **Correction :** le chiffre d'affaires reste basé sur la date de création (statistique de commande), l'argent reçu/remboursé utilise désormais la date propre de chaque transaction (`cashCollectedInRange`), en parcourant toutes les commandes pour ne jamais rater un paiement. **Tests :** `dashboardSeries.test.ts` (4 cas), `financialAuditScenarios.test.ts` (scénario 11).

### ✅ 🔴 C6 — Analyse des montants saisis incorrecte pour les séparateurs de milliers
**Fichier :** `src/domain/money.ts` (`parseAmount`, ancienne implémentation). **Preuve avant correction :** `"20 000"` était analysé comme `20` (erreur ×1000), `"20.000"` pour le FCFA (0 décimale) était tronqué en `20`. **Correction :** nouveau module `src/domain/currencyParser.ts`, gérant tous les types d'espaces et distinguant séparateur décimal/de milliers selon la précision réelle de chaque devise, rejetant les saisies ambiguës plutôt que de deviner. **Tests :** `currencyParser.test.ts` (26 cas couvrant XOF/XAF/GNF/EUR/USD).

### ✅ 🔴 C7 — Sauvegarde de sécurité non chiffrée créée automatiquement
**Fichier :** `src/features/backup/BackupPage.tsx`. **Preuve avant correction :** `handleImportJson` appelait systématiquement `saveTextFile(..., JSON.stringify(safetyBackup)...)` en clair avant toute restauration, même quand l'utilisateur chiffre ses propres sauvegardes. **Correction :** l'utilisateur choisit explicitement (1) s'il veut une sauvegarde de sécurité, (2) si elle doit être chiffrée — rien n'est écrit automatiquement. **Tests :** `BackupPage.test.tsx` (3 cas, rendu React réel avec interception des écritures de fichier).

### ✅ 🟡 C8 — PBKDF2 des sauvegardes sous la cible de sécurité
**Fichier :** `src/domain/backupEncryption.ts`. **Correction :** 100 000 → 600 000 itérations, mesuré (~115 ms sur cette machine de développement), nombre d'itérations stocké par fichier pour la rétrocompatibilité. **Tests :** `backupEncryption.test.ts` (2 nouveaux cas, dont une reproduction authentique d'un ancien fichier à 100 000 itérations).

### ✅ 🟠 C9 — Validation insuffisante des sauvegardes importées
**Fichier :** `src/domain/backup.ts` (`findBackupIntegrityIssues`, nouveau). **Correction :** détection des identifiants en double, références invalides (client/produit/commande inexistant), code de devise invalide, montants de transaction invalides — rejet avant toute écriture en base. **Tests :** `backup.test.ts` (6 nouveaux cas).

### ✅ 🟠 C10 — Code PIN haché par simple SHA-256, verrouillage non persistant
**Fichiers :** `src/domain/pin.ts`, `src/features/auth/PinEntry.tsx`. **Preuve avant correction :** redémarrer l'application réinitialisait le compteur d'échecs à 0, contournant trivialement le verrouillage après 5 essais. **Correction :** PBKDF2-HMAC-SHA256 (avec compatibilité ascendante et mise à niveau transparente des anciens codes), verrouillage persisté dans les réglages (nouvelle version de schéma Dexie v5). **Tests :** `pin.test.ts` (réécrit, 6 cas), `PinEntry.test.tsx` (4 cas, dont un montage simulant un redémarrage avec verrouillage déjà enregistré).

### ✅ ⚪ C11 — Sauvegarde automatique Android activée
**Fichier :** `android/app/src/main/AndroidManifest.xml`. **Correction :** `android:allowBackup` passé à `false`, documenté dans `SECURITY.md`.

### ✅ ⚪ C12 — Libellé de paiement obsolète ("Free Money") et liste de moyens de paiement identique pour tous les pays UEMOA
**Fichier :** `src/domain/countries.ts`. **Correction :** "Mixx by Yas" (vérifié par recherche web), listes différenciées par pays UEMOA selon les opérateurs réellement présents. **Tests :** `countries.test.ts` (5 cas).

### ✅ 🟡 C13 — Photos produit stockées sans compression
**Fichier :** `src/features/catalog/ProductFormPage.tsx`. **Correction :** redimensionnement + compression JPEG via Canvas (`src/lib/imageResize.ts`), sans nouvelle dépendance. **Tests :** `imageResize.test.ts` (mathématiques) + vérification en navigateur réel (`scripts/verify-image-resize.mjs`) : 2,16 Mo → 9,9 Ko.

### ✅ 🟡 C14 — Contraste de texte insuffisant et tailles de police trop petites
**Fichiers :** nombreux composants (`text-slate-400` en mode clair, `text-[10px]`/`text-[11px]`). **Preuve :** 2,56:1 mesuré (seuil requis : 4,5:1). **Correction :** `text-slate-500`/`dark:text-slate-400` (4,76:1 clair, 7,66:1 sombre, vérifié avec un vrai navigateur sur le CSS compilé), tailles de police minimum 12px, cible tactile du bouton retour agrandie à 44px.

### ✅ 🟠 C15 — Aucune configuration de signature pour la build de production Android
**Fichier :** `android/app/build.gradle`. **Correction :** `signingConfig` lisant un `keystore.properties` ignoré par git, versionnement (`versionCode`/`versionName`), processus documenté dans `RELEASE.md`. **Vérifié :** build release réelle signée avec un keystore de test jetable, confirmée non-debuggable et correctement signée, keystore de test ensuite supprimé.

**Limites restantes assumées (documentées, pas des bugs) :**
- Le PIN (4 chiffres, verrouillage 30s après 5 essais) reste une barrière de confort, pas une protection cryptographique forte contre un attaquant patient — voir `SECURITY.md` §1.
- `minifyEnabled` reste `false` pour la build Android release (pas de réduction de code ProGuard/R8), faute de pouvoir tester une build réduite sur un appareil réel dans cet environnement — voir `RELEASE.md` §6.
- La case "non précisée" de `returnRecovery` garde un comportement prudent (coût compté comme perdu) sur la fiche d'une commande individuelle (`deliveryLoss()`), alors que l'indicateur agrégé D (`deliveryLossDetail`) ne devine jamais et la compte à part comme "à clarifier" — un choix délibéré documenté dans `FINANCIAL_RULES.md`, pas une incohérence.

**Bilan :** 241/241 tests passent (95 nouveaux), `tsc --noEmit` propre, `npm run build` propre, build Android debug ET release vérifiées avec les outils réels (`apksigner`, `aapt`), vérifications de contraste et de compression d'image faites avec un vrai moteur Chromium (Playwright), pas seulement en théorie.

---

## 8. Audit "REUSE EXISTING OPEN-SOURCE PROJECTS" (2026-12-04, mission dédiée)

Mission explicitement centrée sur la réutilisation de bibliothèques existantes plutôt que la réinvention. Chaque bibliothèque candidate a été **installée et testée réellement** (pas seulement lue dans la documentation) avant toute décision — voir le détail des commandes exécutées dans `WORKLOG.md` session correspondante.

### ✅ D1 — Répartition proportionnelle des coûts entre plusieurs lignes d'une commande : dérive réelle de l'arrondi
**Fichier :** `src/domain/statistics.ts` (`productProfitability`). **Preuve avant correction, exécutée réellement :** répartir un coût de 100 entre trois lignes de chiffre d'affaires égal donnait `Math.round(100×⅓)` trois fois = 33+33+33 = **99**, pas 100 — une dérive réelle, jamais détectée faute de test dédié. **Décision :** adoption partielle de `dinero.js` (`allocate()`, méthode du plus grand reste) — vérifiée donner 34+33+33=100. Bibliothèque bundlée à zéro dépendance, MIT, utilisée uniquement pour cette fonction (pas pour représenter les montants dans tout le domaine — voir D2 pour pourquoi). **Tests :** `statistics.test.ts` (2 nouveaux cas), reproduisant exactement la dérive puis la correction.

### ✅ D2 — Rejet motivé : base de devises de `dinero.js` incompatible avec MRU (Mauritanie)
**Investigation :** `dinero.js/currencies` modèle MRU en base 5/exposant 1 (ouguiya = 5 khoums), conforme à l'ISO 4217 "à la lettre" mais vérifié (recherche web) que les khoums sont "effectivement obsolètes" dans l'usage réel — toutes les sources pratiques (Intl, l'infobox Wikipédia elle-même) traitent la Mauritanie en 2 décimales standard. **Décision :** ne jamais utiliser la table de devises de `dinero.js` — `allocate()` est utilisé avec un descripteur de devise **construit par l'application elle-même** (base 10, précision issue de notre propre `fractionDigitsFor()`), contournant complètement cette incompatibilité tout en réutilisant l'algorithme correct de la bibliothèque.

### ✅ D3 — Rejet motivé et vérifié : `@internationalized/number` pour l'analyse des montants saisis
**Investigation :** testé réellement son `NumberParser` contre les cas exacts exigés par la mission précédente (voir `AUDIT.md` section 7, point C6). Résultats mesurés : `"20.000"` pour XOF → `null` (rejeté), `"20,000"` pour XOF → `20` (faux, attendu 20000). La bibliothèque est strictement liée à la locale (en fr-FR, le point n'est tout simplement pas un séparateur valide), ce qui est correct pour une app monolingue stricte mais **incompatible avec les habitudes réelles mélangées des vendeurs francophones ouest-africains**, déjà documentées et testées dans `src/domain/currencyParser.ts`. **Décision : rejetée**, `currencyParser.ts` conservé tel quel (déjà correct pour nos 5 formats exigés, 26 tests passants).

### ✅ D4 — Validation structurelle incomplète des sauvegardes importées
**Fichier :** `src/domain/backup.ts` (`isValidBackupFile`). **Preuve avant correction :** la validation ne vérifiait que `customers.every(isPlainObject)` — un objet avec un `id` mais sans `phone`, sans `name` valide, etc. passait silencieusement. **Décision :** schémas Zod centralisés par entité (`src/domain/schemas.ts`), un seul endroit où écrire chaque règle de validation (type, enum, positivité, longueur de code pays/devise). **Choix technique important :** `zod/mini`, pas `zod` classique — mesuré : `zod` classique ajoutait **~25 Ko gzip** supplémentaires à l'écran Sauvegarde (bundle réellement construit et comparé), `zod/mini` seulement **~7 Ko gzip**, grâce à son API fonctionnelle *tree-shakable*. La documentation officielle de Zod elle-même cite "les utilisateurs avec des connexions mobiles lentes dans des zones rurales ou en développement" comme le cas où cette différence compte — exactement notre public cible. **Tests :** `schemas.test.ts` (19 cas), `backup.test.ts` (3 nouveaux cas prouvant des lacunes réelles désormais détectées : prix négatif, champ requis manquant).

### ✅ 🔴 D5 — Historique financier non append-only : une transaction pouvait être supprimée silencieusement
**Fichiers :** `src/db/ordersRepo.ts` (`removeTransaction`, ancienne implémentation), `src/features/orders/TransactionPanel.tsx`. **Preuve avant correction :** le bouton "Suppr." appelait `existing.transactions.filter(t => t.id !== transactionId)` — suppression pure et simple, aucune trace. **Correction :** `voidTransaction()` remplace la suppression par une annulation (`voidedAt`/`voidReason`) — l'enregistrement original reste intact pour toujours ; `netCollected()`/`totalPaid()`/`totalRefunded()` excluent les transactions annulées de leurs totaux sans jamais les faire disparaître de l'historique affiché. Annuler un paiement dont un remboursement dépend est refusé (`validateVoid`). Nouvelle migration Dexie v6 pour les transactions déjà existantes (jamais annulées par défaut). **Tests :** `transactions.test.ts` (7 nouveaux cas), `ordersRepo.test.ts` (3 nouveaux cas, base de données réelle), `migration-v6.test.ts`.

### ✅ D6 — Invariants financiers non vérifiés par des tests de propriétés
**Fichier :** nouveau `src/domain/financialInvariants.property.test.ts`. **Décision :** `fast-check` + `@fast-check/vitest` (dev uniquement, jamais dans le bundle livré — vérifié). 16 propriétés couvrant les 10 invariants de la mission (reste à payer jamais négatif, remboursement jamais supérieur à l'encaissé, annulation préservant l'original, commandes échouées exclues des ventes réalisées, commandes en attente exclues du profit réalisé, déterminisme, non-mélange de devises, rejet des valeurs invalides, réconciliation des totaux du tableau de bord), chacune exécutée sur 300 scénarios générés aléatoirement (4 800 cas au total) — zéro contre-exemple trouvé.

**Dépendances ajoutées :** `dinero.js` (prod, zéro dépendance, usage limité à une fonction), `zod` — importé exclusivement via `zod/mini` (prod, validation centralisée), `fast-check` + `@fast-check/vitest` (dev uniquement). **Dépendances rejetées, avec preuve :** `@internationalized/number`. **Aucun module existant remplacé inutilement** — `currencyParser.ts`, `money.ts`, `profitability.ts` restent le moteur central, inchangés dans leur logique propre.

**Bilan :** 290/290 tests passent (49 nouveaux, dont 16 tests de propriétés représentant ~4 800 scénarios exécutés), `npm run build` propre (vérifié avec `tsc -b`, le seul mode qui type-vérifie réellement ce projet — voir note méthodologique ci-dessous).

**Note méthodologique importante découverte pendant cette session :** `npx tsc --noEmit` sans l'option `-p`/`-b` lit le `tsconfig.json` racine qui ne contient que des références de projet (`"files": []`) — il ne vérifie **rien** en pratique. Seul `npm run build` (qui exécute `tsc -b`) type-vérifie réellement l'ensemble du code, tests inclus. Plusieurs erreurs de type réelles (champs `voidedAt`/`voidReason` manquants dans des schémas Zod et des fixtures de test) n'ont été détectées qu'après avoir relancé `npm run build` — `npx tsc --noEmit` seul les avait laissées passer silencieusement. **Désormais, seul `npm run build` doit être considéré comme une vérification de type faisant foi dans ce projet.**
