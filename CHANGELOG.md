# CHANGELOG.md — Commande Sûre

## 1.4.0 (versionCode 16) — Correction du cas limite `voidedAt = 0` + documentation sécurité exacte (2026-12-06)

Android : package `com.commandesure.app` inchangé, `versionName` 1.4.0, `versionCode` 16. Aucun calcul financier,
aucune règle métier, aucun schéma de base, aucun format de sauvegarde modifié dans cette passe — corrections
ciblées + documentation, uniquement.

### Corrigé — `voidedAt = 0` traité comme annulé partout
- **Cause :** `0` est un horodatage d'annulation valide (ex. enregistrement restauré dont l'horloge part de 0),
  mais `0` est falsy en JavaScript. Deux vérifications de vérité (`if (target.voidedAt)` dans
  `validateVoid`, `Boolean(transaction.voidedAt)` dans `TransactionPanel`) traitaient donc une opération annulée
  à `voidedAt = 0` comme encore active : seconde annulation possible, et statut affiché incorrect (montant non
  barré, bouton "Annuler" toujours proposé).
- **Correctif :** comparaisons explicites `!= null` dans `src/domain/transactions.ts` (`validateVoid`) et
  `src/features/orders/TransactionPanel.tsx` (statut `isVoided` : ligne barrée + mention "Annulée le" +
  masquage du bouton "Annuler"). Balayage complet de `src/` : aucune autre vérification de vérité sur
  `voidedAt` ne subsiste (les seuls autres usages filtrent déjà avec `== null`, ex. `RefundSheet.tsx`).
- Les oracles du test de propriétés `financialInvariants.property.test.ts` (qui génèrent des `voidedAt`
  dès `0`) ont été alignés sur la même règle `!= null`.
- **Tests de régression ajoutés (non exécutés dans cet environnement — voir ci-dessous) :**
  `transactions.test.ts` (`voidedAt = 0` reconnu annulé, exclu de `netCollected`/`totalPaid`/`totalRefunded`,
  `validateVoid` refuse avec l'erreur exacte) et `ordersRepo.test.ts` (seconde annulation refusée après
  `voidedAt = 0` forcé en base, enregistrement intact). La logique corrigée a été exécutée pour vérification
  autrement (module réel transpilé + assertions directes : voir `RELEASE_1.4.0_NOTES.md`).

### Corrigé — documentation sécurité sur les sauvegardes automatiques
- `SECURITY.md` §3 affirmait que les sauvegardes automatiques n'étaient **pas** chiffrées. C'était vrai en
  1.2.0, mais faux depuis l'ajout (non journalisé à l'époque) du chiffrement : chaque génération est
  désormais une enveloppe AES-256-GCM (`version: 2`, IV frais à chaque écriture) chiffrée avec une clé
  aléatoire de 256 bits propre à l'appareil, conservée dans le stockage sécurisé Android (Keystore) via
  `@aparajita/capacitor-secure-storage`. §3 réécrit pour refléter exactement l'implémentation
  (`src/lib/autoBackup.ts`, `src/lib/autoBackupKey.ts`, `src/domain/backupEncryption.ts`) et ses limites
  réelles : locales à l'appareil uniquement, aucune récupération cross-device (clé liée à l'appareil),
  déclenchées par les événements de cycle de vie (pas garanties app fermée), IndexedDB lui-même non chiffré,
  exports manuels protégés par mot de passe toujours indispensables pour migrer/sauvegarder hors appareil.

### Documenté — correctif navigation/paiement déjà appliqué
- Le bug du bouton "Suivant" de l'assistant de commande qui soumettait la commande immédiatement (en sautant
  l'étape Paiement), signalé comme CONFIRMÉ dans `.maestro/README.md`, **est corrigé dans le code livré** :
  tous les boutons de l'assistant sont en `type="button"` avec appel direct à `handleSubmit`
  (`src/features/orders/OrderFormPage.tsx`), couvert par `e2e/order-wizard.spec.ts`. La section obsolète de
  `.maestro/README.md` a été corrigée en conséquence. La suite Maestro elle-même reste non exécutée ici
  (aucun émulateur disponible) — un scénario de remboursement Android dédié
  (`.maestro/flows/14_android_refund.yaml`) a été ajouté, marqué NON EXÉCUTÉ.

### Tests — état honnête
- Suite complète (`vitest`, Playwright, Maestro, build, sync Capacitor, build Gradle) : **non exécutable
  dans cet environnement** (aucun shell/Node/SDK/émulateur ; Node 22 + JDK 21 requis, cf. CI). À exécuter via
  GitHub Actions (`.github/workflows/android-e2e.yml`) ou une machine de développement avant toute
  publication. Les chiffres des rapports précédents (ex. 530 tests vitest, 10 Playwright pour la 1.2.0) ne
  sont **pas** présentés comme une validation de la 1.4.0.

## 1.2.0 (versionCode 10) — Cohérence des projections financières + sauvegarde automatique locale (2026-12-05)

### Partie 1 — Corrigé : projections financières incohérentes
- **`summarize().revenueProjected`** ("Ventes en cours" sur le tableau de bord) sommait toutes les commandes non annulées, y compris une commande refusée, retournée ou à confirmation refusée — confirmé et corrigé avec la même règle `isClosedForProjection` déjà appliquée ailleurs.
- **Compteurs du tableau de bord** : une commande à confirmation refusée comptait comme "En attente"/"Confirmées"/"En livraison" selon son `deliveryStatus`. Nouvelle catégorie distincte "Confirmation refusée", qui n'apparaît que si elle concerne au moins une commande.
- **Graphique quotidien** (`buildDailySeries`) : la barre "Commandes créées" incluait les commandes refusées/retournées/à confirmation refusée. Corrigé avec la même règle ; l'argent réellement reçu/remboursé reste visible pour **toute** commande, quel que soit son statut, comme déjà vérifié.
- **Statistiques de livraison** (`computeRates`) : une commande à confirmation refusée restait comptée comme "en cours" (non résolue), diluant le dénominateur. Elle compte désormais comme résolue, avec un nouveau taux distinct `declinedRate` — jamais mélangé avec le taux de refus de livraison (`refusedRate`), qui reste un concept différent.
- **Vérifié, préservé sans modification** : une commande livrée conserve son bénéfice réellement réalisé même si sa confirmation est marquée refusée après coup ; les pertes de livraison et les stocks récupérés restent calculés normalement pour les commandes refusées/retournées ; aucune transaction réelle ne disparaît de l'historique.
- **Erreur trouvée et corrigée avant livraison** : ma première version de `isClosedForProjection` excluait par erreur une commande déjà livrée si sa confirmation était refusée après coup — contraire à l'exigence de préservation. Détecté par mon propre test, corrigé immédiatement.

### Partie 2 — Ajouté : sauvegarde automatique locale
- **Nouveau module `src/lib/autoBackup.ts`** : crée des sauvegardes automatiques dans le stockage privé de l'application (`@capacitor/filesystem`, déjà une dépendance du projet — aucune nouvelle dépendance ajoutée), déclenchées après des changements réels de données (avec un délai minimum de 10 minutes, jamais à chaque frappe) et au minimum toutes les 6 heures par sécurité. Réutilise intégralement `exportBackup`/`restoreBackup`/`findBackupIntegrityIssues` déjà existants — même format, mêmes migrations, même validation que l'export manuel.
- **Écriture atomique et validée** : chaque nouvelle sauvegarde est écrite dans un fichier temporaire, relue, validée, puis seulement alors mise en place — un échec en cours d'écriture (coupure, espace insuffisant) n'endommage jamais une génération précédente valide. 5 générations conservées ; les plus anciennes ne sont supprimées qu'après confirmation qu'une nouvelle génération est valide.
- **Décision explicite et documentée (voir SECURITY.md §3) : ces sauvegardes automatiques ne sont PAS chiffrées.** Aucune interaction utilisateur n'est disponible pour fournir un mot de passe lors d'une sauvegarde automatique silencieuse, et stocker une clé de chiffrement accessible au code de l'application reviendrait à la placer à côté des données qu'elle est censée protéger — une fausse sécurité que ce projet refuse d'implémenter. Elles ont exactement le même niveau de protection que la base Dexie en direct (sandboxing Android, rien de plus) et protègent contre une erreur ou une corruption — **pas contre la perte, le vol ou la casse du téléphone**. La sauvegarde chiffrée manuelle existante (mot de passe + AES-256-GCM) reste la seule protection pour des données quittant l'appareil.
- **`android:allowBackup` reste `false`** : non modifié. La sauvegarde automatique du système Android (vers le compte Google de l'utilisateur) n'a pas été activée — son fonctionnement avec le stockage WebView/IndexedDB est historiquement peu fiable selon la version d'Android, et l'activer enverrait des données non chiffrées hors de l'appareil sans passer par le mécanisme propre à l'application. Ce choix est documenté, pas silencieux.
- **Nouvelle section dans l'écran Sauvegarde** : statut (activée/désactivée), date de la dernière sauvegarde réussie, destination, avertissement d'échec, bouton "Sauvegarder maintenant", et bouton de restauration avec confirmation.
- Déclenchement : vérification périodique (toutes les 5 minutes) pendant que l'app est ouverte, et à chaque mise en arrière-plan. **Limite explicite** : aucune exécution n'est possible lorsque l'application est complètement fermée sans un nouveau plugin natif de tâche de fond — non ajouté, pour respecter la consigne de ne pas introduire de dépendance superflue.

### Ajouté — tests
- 7 nouveaux tests pour les corrections de la partie 1 (compteurs du tableau de bord, graphique quotidien, taux de confirmation refusée), tous exécutés sur le rendu réel des composants.
- 16 nouveaux tests pour `autoBackup.ts`, exécutés contre la vraie implémentation web de `@capacitor/filesystem` (adossée à `fake-indexeddb`, pas de simulation superficielle) : déclenchement après changement réel, anti-rafale, sauvegarde périodique, désactivation, rotation des générations, restauration complète, rejet d'une sauvegarde corrompue sans toucher aux données existantes, échec d'écriture sans perte des générations précédentes, compatibilité après évolution du schéma.
- 7 nouveaux tests pour la nouvelle section de l'écran Sauvegarde.
- Nouvelle version Android de production (versionCode 10, versionName 1.2.0) signée avec la **même clé de production** que les versions précédentes.

## 1.1.7 (versionCode 9) — Confirmation refusée exclue des projections financières (2026-12-05)

### Précision
- Les projections financières ne vivent pas dans `ordersRepo` (ce fichier ne contient que des opérations CRUD) mais dans `src/domain/profitability.ts` et `src/domain/statistics.ts`, consommés par `DashboardPage` et `StatsPage`.

### Corrigé — confirmation refusée ignorée par les projections
- **`confirmationStatus` et `deliveryStatus` sont définis indépendamment dans `OrderDetailPage`** : un vendeur peut marquer une confirmation comme refusée sans jamais changer le statut de livraison. Or `expectedProfit`, `outstandingAmount`, `productProfitability`, `areaProfitability` et `sourceRevenue` ne filtraient que sur `deliveryStatus` — une commande à confirmation refusée mais toujours à `new`/`awaiting_confirmation` continuait donc à gonfler le chiffre d'affaires prévisionnel, le bénéfice projeté, les classements par produit/ville/source, et le montant restant à encaisser, comme s'il s'agissait d'une vente active.
- Nouvelle fonction centrale `isClosedForProjection` (dans `profitability.ts`) : exclut une commande dès que son statut de livraison est déjà fermé (refusé/retourné/annulé) **ou** que sa confirmation est refusée. Utilisée par les cinq fonctions concernées.
- **Correction trouvée et corrigée pendant le développement, avant livraison** : ma première version excluait aussi, à tort, une commande déjà **livrée** dont la confirmation aurait été marquée refusée après coup — ce qui aurait fait disparaître une vente réellement réalisée des classements de rentabilité, contrairement à l'exigence explicite de préservation. Corrigé : une commande `delivered` n'est plus jamais exclue par cette règle, quel que soit `confirmationStatus`.
- **Signalement ajouté** dans `OrderDetailPage` : un bandeau d'avertissement apparaît quand la confirmation est refusée alors que la livraison est toujours en cours (préparation/expédition/transit), pour que le vendeur puisse corriger la situation lui-même — aucun blocage, aucune suppression automatique.

### Ajouté
- Tests prouvant l'exclusion d'une commande à confirmation refusée + livraison en attente (prévisionnel, montant à encaisser, classements par produit/ville/source).
- Tests prouvant l'inclusion d'une commande à confirmation en attente + livraison en attente, et d'une commande confirmée + livraison en cours.
- Test prouvant qu'une commande déjà livrée conserve son bénéfice réellement réalisé même si sa confirmation est marquée refusée après coup.
- Test prouvant qu'une commande refusée après une tentative de livraison continue d'être traitée selon les règles de refus déjà existantes.
- Nouvelle version Android de production (versionCode 9, versionName 1.1.7) signée avec la **même clé de production** que les versions précédentes.

### Non modifié (sur demande explicite)
- Calculs de remboursement, compatibilité des anciennes sauvegardes, et toutes les autres corrections déjà validées.

## 1.1.6 (versionCode 8) — Compatibilité ascendante pour les quantités d'article historiques (2026-12-05)

### Précision importante
- **La contrainte d'entier (`z.int()`) sur `OrderItem.quantity` dans les schémas de sauvegarde existait déjà avant la version 1.1.5** — elle n'a pas été introduite par le correctif du formulaire de cette version. Le vrai risque est antérieur : une commande créée via l'ancien `ItemsEditor` (avant 1.1.5) a pu enregistrer une quantité décimale dans la base locale réelle d'un vendeur ; exporter puis restaurer cette même donnée a toujours échoué à cause de cette contrainte, même du temps de la 1.1.4. Ce correctif traite ce problème réel, indépendamment de son origine exacte.

### Corrigé — compatibilité ascendante des quantités d'article
- **`OrderItemSchema.quantity` exigeait un entier**, ce qui aurait rendu irrestaurable toute sauvegarde contenant une commande historique à quantité décimale (ex. 1,5), sans qu'aucune donnée ne soit réellement corrompue — juste un format hérité d'avant le correctif du formulaire. Le schéma accepte désormais un nombre décimal historique sans le modifier ni l'arrondir (borné par `Number.MAX_SAFE_INTEGER` pour rejeter un fichier corrompu ou forgé), tandis que `ItemsEditor` continue d'exiger un entier strictement positif pour toute nouvelle saisie — aucun montant historique n'est recalculé ou retouché.
- **`ItemsEditor` et `ProductFormPage` utilisent désormais `Number.isSafeInteger()`** (au lieu de `Number.isInteger()`), alignant exactement la borne supérieure du formulaire sur celle des schémas Zod (`Number.MAX_SAFE_INTEGER`). `ProductSchema.quantity` reçoit la même borne pour rester cohérent avec son propre formulaire (un produit ne peut jamais avoir eu de quantité décimale historique, seule la borne supérieure change).

### Vérifié
- Une sauvegarde créée par la version 1.1.5 (donc sans quantité décimale) continue de se restaurer sans le moindre incident.

### Ajouté
- Tests prouvant qu'une commande historique avec quantité 1,5 ou 2,75 est acceptée et restaurée sans modification, tandis qu'une quantité nulle, négative, ou dépassant `Number.MAX_SAFE_INTEGER` reste rejetée.
- Tests component-level confirmant le rejet d'une quantité dépassant `Number.MAX_SAFE_INTEGER` dans `ItemsEditor` et `ProductFormPage`.
- Tests unitaires directs sur `OrderItemSchema` couvrant les mêmes cas (décimal accepté, zéro/négatif/Infinity/NaN/trop grand rejetés).

## 1.1.5 (versionCode 7) — Sixième vague de corrections après relecture de l'APK 1.1.4 (2026-12-05)

### Corrigé — quantité d'article dans une commande (OrderForm)
- **`ItemsEditor` (ajout manuel d'un article à une commande) utilisait `Math.max(1, Number(quantity) || 1)`**, qui acceptait silencieusement une quantité décimale (1,5 reste 1,5) et transformait silencieusement une quantité négative, nulle, vide ou invalide en 1 — sans jamais avertir le vendeur. Remplacé par une validation explicite (entier strictement positif), identique à la règle déjà imposée par `OrderItemSchema` (`z.int()` + `z.positive()`) côté sauvegarde — formulaire et schéma appliquent désormais exactement la même règle.
- **Vérifié, non modifié** : une commande existante (ou une sauvegarde) contenant une quantité décimale héritée de ce bug n'est ni arrondie ni modifiée silencieusement — elle est détectée et le fichier est rejeté tel quel par la validation de sauvegarde déjà en place, sans toucher à la donnée originale (confirmé par test).
- **Vérifié, non modifié** : une sauvegarde fraîchement exportée par l'application (avec des quantités désormais toujours valides) se restaure sans aucun rejet lié à la quantité (confirmé par un test de bout en bout export → validation).

### Vérifié — sécurité locale
- `allowBackup=false`, `debuggable=false` en version release, signature avec la clé de production : inchangés, revérifiés sur l'APK compilée.
- Hachage du code PIN (PBKDF2-HMAC-SHA256, 100 000 itérations) et chiffrement des sauvegardes (AES-256-GCM + PBKDF2 600 000 itérations, bornes anti-abus) : inchangés, conformes à SECURITY.md.
- Aucun secret (PIN, mot de passe) n'est jamais écrit dans les journaux (`console.*`) ; aucun `dangerouslySetInnerHTML`/`eval` dans le code source ; aucune clé ni fichier de signature n'est empaqueté dans l'APK compilée (vérifié en inspectant son contenu).
- **Nouvelle observation, non corrigée** : l'application demande la permission `android.permission.INTERNET` dans le manifeste, mais aucun appel réseau sortant (`fetch`/`XMLHttpRequest`) n'existe nulle part dans le code source — le seul usage d'une URL externe est le lien WhatsApp (`https://wa.me/...`), ouvert via le système (délègue à une autre application, ne nécessite pas cette permission pour l'app elle-même). Retirer cette permission réduirait la surface d'attaque et correspondrait mieux au positionnement "hors-ligne" de l'application. Non modifié dans cette version : impossible de vérifier en toute sécurité dans ce bac à sable (aucun émulateur/appareil disponible) qu'un retrait de permission ne casse pas le chargement du WebView sur un vrai appareil — à tester manuellement avant d'appliquer ce changement.

### Ajouté
- Tests prouvant l'acceptation des quantités 1 et 5, et le rejet de 1,5 / 0 / -2 / vide, au niveau du formulaire réellement rendu.
- Test prouvant qu'une quantité décimale dans une sauvegarde est rejetée sans être modifiée.
- Test de bout en bout prouvant qu'une sauvegarde fraîchement exportée se restaure sans incident.
- Nouvelle version Android de production (versionCode 7, versionName 1.1.5) signée avec la **même clé de production** que les versions précédentes.

## 1.1.4 (versionCode 6) — Cinquième vague de corrections après relecture de l'APK 1.1.3 (2026-12-05)

### Corrigé — unicité des numéros de commande dans les sauvegardes
- **Deux commandes portant le même `orderNumber` (mais des `id` différents) n'étaient pas détectées** — seuls les doublons d'`id` étaient vérifiés. `orderNumber` est l'identifiant visible par le vendeur ("Commande #N") ; un doublon y est désormais détecté et rejeté.

### Corrigé — cohérence financière des sauvegardes
- **Rien ne vérifiait la cohérence interne des transactions d'une commande dans une sauvegarde** : un remboursement supérieur à ce qui a été payé, un solde net négatif, un `full_refund` ne correspondant pas exactement au solde remboursable, ou un `paymentStatus` ne correspondant pas aux transactions réelles, passaient tous inaperçus. Chaque commande voit désormais son historique de transactions rejoué avec exactement la même règle de validation utilisée à la création d'une transaction (`validateTransaction`), transactions annulées exclues comme il se doit.

### Corrigé — prix strictement positifs dans les sauvegardes
- **`Product.sellingPrice` et `OrderItem.unitSellingPrice` acceptaient 0 dans les schémas de validation**, alors que les formulaires (`ProductFormPage`, `ItemsEditor`) exigent déjà un prix strictement positif. Les deux schémas exigent désormais la même règle que les formulaires. Les coûts (`purchaseCost`, `unitCost`, `packagingCost`) restent non négatifs, comme demandé.

### Corrigé — quantité indicative
- **Le champ quantité de `ProductFormPage` n'avait aucune validation** (`Number(quantity) || 0` accepte silencieusement un nombre négatif ou non entier, ne filtrant que le texte non numérique). Une quantité négative ou non entière est désormais rejetée avec un message clair ; zéro reste accepté. Le schéma de validation des sauvegardes (`Product.quantity`) applique maintenant la même règle à l'import.

### Ajouté
- Tests prouvant la détection de deux commandes partageant le même numéro.
- Tests prouvant le rejet d'un remboursement supérieur aux paiements, d'un statut « payé » sans paiement enregistré, et l'acceptation d'une commande saine avec plusieurs remboursements et transactions annulées mélangés.
- Tests prouvant le rejet d'un prix de vente nul (produit et article de commande) et d'une quantité négative, au niveau du schéma et au niveau d'une sauvegarde complète.
- Tests component-level prouvant le rejet d'une quantité négative ou non entière dans le formulaire produit réellement rendu, et l'acceptation d'une quantité nulle.
- Nouvelle version Android de production (versionCode 6, versionName 1.1.4) signée avec la **même clé de production** que les versions précédentes.

### Non modifié (sur demande explicite)
- Les calculs de rentabilité par produit, ville et source (`productProfitability`, `areaProfitability`, `sourceRevenue`) n'ont subi aucune modification ce tour-ci.

## 1.1.3 (versionCode 5) — Quatrième vague de corrections après relecture de l'APK 1.1.2 (2026-12-05)

### Corrigé — trouvé pendant la simulation d'utilisation réelle, pas signalé par l'utilisateur
- **L'historique des changements de statut d'une commande pouvait s'afficher dans le mauvais ordre** lorsque plusieurs changements de statut survenaient à la même milliseconde (ex. passer rapidement « en préparation » → « expédiée » → « livrée » coup sur coup) : `changedAt` utilisait `Date.now()` sans garantie d'unicité, et le tri de Dexie ne préserve pas l'ordre réel en cas d'égalité. Reproduit de façon déterministe (horloge figée dans un test), confirmé intermittent (1 échec sur plusieurs exécutions de la suite complète), et corrigé avec une horloge strictement croissante dédiée à cet historique.

### Vérifié, non corrigé — pas de double déduction trouvée
- **Hypothèse à vérifier : une double déduction des remboursements dans le calcul de rentabilité par ville et par source.** Après relecture complète du code (`areaProfitability`, `sourceRevenue` dans `src/domain/statistics.ts`) et calcul manuel vérifié par test, le remboursement n'est déduit qu'une seule fois (`orderTotal(order) - totalRefunded(order.transactions) - costOfGoods(order) - orderCosts(order)`), exactement comme pour la rentabilité par produit. Aucune des deux fonctions n'appelle `collected()` (qui est déjà net des remboursements) en combinaison avec une seconde soustraction de remboursement. Quatre nouveaux tests avec des valeurs attendues calculées à la main (remboursement partiel et total, ville et source) confirment l'absence de double déduction.

### Corrigé — compteur de commandes manquant
- **Une sauvegarde contenant des commandes mais sans aucun compteur `orderNumber` n'était pas rejetée** — seule la comparaison "valeur trop basse" existait, pas l'absence totale du compteur (`data.counters.find(...)` renvoyant `undefined` faisait échouer silencieusement la condition). `db.nextOrderNumber()` serait alors reparti de 1 après restauration. Désormais détecté et rejeté.

### Corrigé — suppression des commandes
- **Une commande en préparation, expédiée, en transit ou annulée — sans paiement, sans dépense, sans historique de statut — pouvait encore être supprimée définitivement.** Seules `delivered`/`refused`/`returned` étaient protégées. Toute commande dont le traitement a commencé, ou qui a atteint un résultat final (y compris `cancelled`), est désormais archivée au lieu d'être supprimée ; seules les commandes encore à `new`/`awaiting_confirmation`/`confirmed` restent supprimables directement.

### Corrigé — cohérence des types de transaction
- **`full_refund` n'imposait pas que le montant corresponde exactement au solde net remboursable** — un remboursement "total" inférieur au montant réellement collecté était accepté, laissant de l'argent non comptabilisé comme remboursé. Désormais rejeté si le montant ne correspond pas exactement au solde restant à rembourser.
- **`full_payment` n'imposait pas que le montant couvre au moins le solde restant dû** — un paiement "intégral" inférieur au solde était accepté. Désormais rejeté si le montant est inférieur au solde restant dû (un montant supérieur reste accepté, comme trop-perçu déjà pris en charge ailleurs).
- Les montants strictement positifs étaient déjà imposés pour toute transaction — vérifié, aucune correction nécessaire ici.

### Ajouté
- Tests avec remboursement partiel et total vérifiant la rentabilité par ville et par source avec des valeurs calculées à la main (pas seulement une cohérence interne).
- Tests prouvant qu'une sauvegarde avec des commandes mais sans compteur est rejetée, au niveau de la validation pure et au niveau de bout en bout (export réel → détection → non-restauration).
- Tests prouvant qu'une commande créée directement avec le statut « expédiée » (et « en préparation », « en transit », « annulée ») est archivée et non supprimée.
- Tests prouvant le rejet d'un paiement intégral incomplet et d'un remboursement total incomplet, au niveau de la validation pure et au niveau du dépôt (`addTransaction`).
- Nouvelle version Android de production (versionCode 5, versionName 1.1.3) signée avec la **même clé de production** que les versions précédentes.

## 1.1.2 (versionCode 4) — Troisième vague de corrections après relecture de l'APK 1.1.1 (2026-12-05)

### Corrigé — rentabilité par produit
- **`productProfitability` (classement "produits les plus/moins rentables") ne déduisait aucun remboursement** de la marge réelle d'un produit livré, même quand un remboursement avait bien été enregistré sur la commande. Un remboursement non annulé est désormais réparti entre les lignes de la commande au prorata de leur part du chiffre d'affaires — exactement la même méthode (`dinero.js`/`allocate`) déjà utilisée pour répartir les frais de livraison/emballage/pub entre produits — et les parts se somment exactement au montant remboursé. `areaProfitability` et `sourceRevenue`, qui avaient la même lacune, ont été corrigées de façon identique par cohérence.

### Corrigé — suppression des commandes
- **Une commande déjà livrée, refusée ou retournée, mais sans paiement, sans historique de statut et sans dépense liée, pouvait encore être supprimée définitivement**, effaçant la preuve qu'une vente (ou un échec de livraison) avait réellement eu lieu. `Order` gagne un champ `archived` (même principe que `Customer.archived`/`Product.archived`, migration Dexie v7) : une telle commande est désormais archivée au lieu d'être supprimée. Ce champ n'affecte aucun calcul financier — une commande archivée continue de compter normalement dans toutes les statistiques. Une sauvegarde exportée avant l'ajout de ce champ reste restaurable (rétrocompatibilité vérifiée par test).

### Corrigé — validation des montants
- **Un champ "obligatoire et strictement positif" laissé vide était accepté silencieusement et enregistré comme 0** (prix de vente dans le formulaire produit, prix d'un article saisi manuellement dans une commande) — `parseAmount` renvoie 0 pour une entrée vide, et l'ancienne validation traitait tout champ vide comme valide sans distinction. Un champ vide est désormais rejeté quand la contrainte est "strictement positif" ; un champ "positif ou nul" (coût, frais) reste accepté vide (équivalent à 0, cas déjà correct).

### Corrigé — sauvegardes
- **Deux compteurs portant le même nom dans un fichier de sauvegarde n'étaient pas détectés**, alors que la table `counters` est indexée par nom dans Dexie (une collision silencieuse à la restauration). Détecté désormais.
- **Rien ne vérifiait que le compteur de numéros de commande n'était pas inférieur au plus grand numéro de commande déjà présent dans le fichier** — un fichier corrompu avec un compteur trop bas aurait permis à une commande future de réutiliser un numéro déjà attribué. Vérifié désormais, avant toute restauration.

### Ajouté
- Tests prouvant la répartition correcte d'un remboursement entre plusieurs produits d'une même commande (y compris la vérification que les parts se somment exactement au montant remboursé), et qu'un remboursement annulé n'a aucun effet.
- Tests prouvant qu'une commande livrée, refusée ou retournée sans aucun autre lien ne peut pas être supprimée définitivement, et que son archivage ne modifie aucun total financier.
- Test de non-régression prouvant qu'une sauvegarde authentique antérieure à l'ajout du champ `archived` reste restaurable sans erreur.
- Tests prouvant le rejet d'un prix de vente vide dans ProductForm (au niveau du composant réellement rendu) et dans la saisie manuelle d'article d'OrderForm (nouveau fichier `ItemsEditor.test.tsx`).
- Tests prouvant la détection de compteurs en double et d'un compteur de numéro de commande trop bas, et un test d'intégration bout en bout confirmant qu'une restauration ne peut jamais faire réutiliser un numéro de commande déjà attribué.
- Nouvelle version Android de production (versionCode 4, versionName 1.1.2) signée avec la **même clé de production** que les versions précédentes.

## 1.1.1 (versionCode 3) — Deuxième vague de corrections après relecture de l'APK release (2026-12-04)

### Corrigé — fiabilité financière
- **`realizedSalesMargin` (le "Bénéfice sur les commandes livrées" affiché en haut du tableau de bord) ne déduisait aucun remboursement.** Un remboursement partiel ou total effectué après livraison gonflait donc ce chiffre de bénéfice. Il déduit désormais tout remboursement non annulé (`totalRefunded`), conformément à la définition comptable standard du chiffre d'affaires net (CA brut − retours/remboursements). Les remboursements annulés restent sans effet, comme pour tous les autres indicateurs.

### Corrigé — statistiques
- **`productProfitability`, `areaProfitability` et `sourceRevenue` mélangeaient les commandes refusées/retournées avec les ventes actives et livrées** dans les classements "produits/zones/sources les plus rentables" — une commande refusée gonflait ou polluait le chiffre d'affaires et le bénéfice projeté comme si elle faisait encore partie du pipeline de vente. Ces trois fonctions excluent désormais les commandes refusées/retournées/annulées, cohérent avec la règle déjà appliquée à l'indicateur A (`expectedProfit`). Leur coût réel reste visible via les métriques dédiées (`averageReturnCost`, `deliveryLoss`).

### Corrigé — suppression des produits
- **`deleteProduct` supprimait définitivement un produit même s'il était référencé dans une commande historique**, ce qui aurait rendu impossible de distinguer "ce produit a été réellement vendu puis retiré" de "cet identifiant produit n'a jamais existé". Un produit référencé par au moins une commande est désormais archivé au lieu d'être supprimé (il disparaît du catalogue actif sans toucher à l'historique).

### Corrigé — intégrité des données / suppression des commandes
- **`deleteOrder` ne vérifiait que les transactions** avant de refuser une suppression définitive. Une commande sans transaction mais avec un historique de changement de statut, ou avec une dépense qui lui est rattachée, pouvait quand même être supprimée définitivement — orphelinant ces enregistrements. Les trois types de références (transactions, historique de statut, dépenses) sont désormais vérifiés avant toute suppression définitive de commande.

### Corrigé — code PIN
- **Le nombre d'itérations PBKDF2 par défaut pour le code PIN (50 000) a été doublé (100 000)**, après mesure réelle du coût (~12 ms sur cette machine de développement, donc largement sous la seconde même avec une marge x5-x10 pour un téléphone d'entrée de gamme) — un gain de sécurité mesurable sans impact perceptible sur la rapidité du déverrouillage. Les anciens codes PIN (hashés à 50 000 itérations, ou avec l'ancien schéma pré-PBKDF2) continuent de fonctionner sans interruption : le nombre d'itérations utilisé est celui stocké avec chaque code, jamais recalculé depuis la valeur par défaut actuelle.
- **Le plancher accepté pour le nombre d'itérations PBKDF2 importé (réglages ou sauvegarde chiffrée) était trop permissif (1 000)**, ce qui aurait permis à une sauvegarde corrompue ou forgée d'imposer silencieusement un code PIN quasi instantané à casser. Relevé à 10 000 (réglages) et 50 000 (sauvegarde chiffrée) — en dessous de toute valeur jamais réellement produite par l'application.

### Ajouté
- Tests prouvant qu'un remboursement (non annulé) réduit bien le bénéfice affiché sur une commande livrée, et qu'un remboursement annulé n'a aucun effet.
- Tests prouvant qu'une commande refusée/retournée n'apparaît plus dans les classements de rentabilité produit/zone/source.
- Tests prouvant l'archivage (et non la suppression) d'un produit référencé par une commande.
- Tests prouvant le refus de suppression d'une commande ayant un historique de statut ou une dépense liée, même sans transaction.
- Tests prouvant la compatibilité d'un code PIN créé avec l'ancien nombre d'itérations, et le rejet d'un nombre d'itérations PBKDF2 importé trop faible ou trop élevé.
- Nouvelle version Android de production (versionCode 3, versionName 1.1.1) signée avec la **même clé de production** que la version précédente.

## Non publié — Corrections réelles du code métier (version APK 8) (2026-12-04, suite)

### Corrigé — fiabilité financière
- **Trois fonctions dupliquaient le calcul des paiements/remboursements indépendamment de la règle centrale `isActiveTransaction()`** et ne filtraient pas les transactions annulées : `cashCollectedInRange`, `buildDailySeries` (graphique du tableau de bord) et le calcul de `summary.refunded`. Un remboursement annulé pouvait donc encore gonfler le total remboursé affiché. Les trois utilisent désormais la même règle, partout.
- **Incohérence entre la perte de livraison par commande (`deliveryLoss`) et son agrégat (`totalDeliveryLosses`)** : l'agrégat ne déduisait l'encaissement que des coûts opérationnels, pas du coût de la marchandise perdue/endommagée, ce qui pouvait sous-estimer l'effet d'un acompte déjà versé. Les deux calculs partagent désormais une seule implémentation (`deliveryLossDetail`), vérifiée par un test qui prouve leur égalité exacte.
- **`sourceRevenue` (statistiques par source de commande) ne distinguait pas le chiffre d'affaires réel (livré) du prévisionnel**, contrairement aux statistiques produit/zone déjà corrigées. Ajout d'un champ `realizedMargin` (marge réelle, `null` tant qu'aucune commande de cette source n'est livrée).

### Corrigé — montants négatifs
- **Le formulaire ne refusait pas un montant négatif** (ex. "-20 000 XOF" pour un prix de vente) alors que la logique métier le suppose toujours positif. Ajout d'une contrainte de signe (`positive` / `nonNegative`) appliquée à la validation de chaque champ monétaire : prix de vente et montant de transaction strictement positifs, coûts/frais positifs ou nuls. Le parsing multi-devise n'est pas modifié.

### Corrigé — conservation de l'historique
- **Une commande ayant un historique de paiement pouvait être supprimée définitivement** (`db.orders.delete`), effaçant tout l'historique financier associé sans trace. La suppression définitive est désormais refusée dès qu'une commande a au moins une transaction ; la page détail commande propose de la clore via le statut "Annulée" (déjà pris en charge par l'historique de statuts existant) à la place.

### Corrigé — sécurité des sauvegardes
- **Les doublons d'identifiant de transaction, de tarif de zone de livraison et d'historique de statut n'étaient pas détectés**, ni les références d'historique de statut vers une commande inexistante, ni les réglages ou compteurs eux-mêmes. `findBackupIntegrityIssues` couvre maintenant ces cas.
- **Le nombre d'itérations PBKDF2 importé (réglages ou enveloppe de sauvegarde chiffrée) n'avait aucune limite** — un fichier corrompu ou forgé aurait pu imposer un nombre d'itérations extrême et bloquer le téléphone plusieurs minutes au déchiffrement, ou au contraire un nombre trop faible affaiblissant silencieusement la protection. Bornes ajoutées (1 000 à 2 000 000) côté schéma de réglages et côté enveloppe de sauvegarde chiffrée.

### Ajouté
- Tests component-level (`ProductFormPage.test.tsx`) prouvant, via le formulaire réellement rendu, qu'un prix de vente négatif/nul ou un coût d'achat négatif sont rejetés et ne sont jamais enregistrés.
- Tests pour la protection de `deleteOrder`, pour les nouveaux contrôles de sauvegarde, et pour les bornes PBKDF2.
- Version Android de production signée (clé de production générée pour ce projet, `debuggable=false`, `allowBackup=false` confirmés sur l'APK compilé).

## Non publié — Réutilisation de bibliothèques open-source éprouvées (2026-12-04, suite)

### Corrigé
- **La répartition d'un coût de commande entre plusieurs lignes de produits pouvait dériver du montant réel** (ex. 100 réparti en trois tiers égaux donnait 99 au lieu de 100). Corrigé avec `dinero.js` (méthode du plus grand reste) — la somme des parts correspond désormais toujours exactement au coût réel.
- **Une transaction (paiement/remboursement) pouvait être supprimée définitivement de l'historique.** Elle est désormais annulée (et non supprimée) : l'enregistrement d'origine reste consultable pour toujours, l'annulation exige un motif, et annuler un paiement dont un remboursement dépend est refusé.
- **La validation des sauvegardes importées ne vérifiait que la forme générale des objets**, pas leurs champs (un prix négatif ou un champ requis manquant passait inaperçu). Schémas de validation centralisés (un par type de donnée) désormais appliqués à l'import.

### Ajouté
- Historique de paiement append-only : chaque commande affiche désormais les opérations annulées avec leur motif, sans jamais les faire disparaître.
- Tests de propriétés (des centaines de scénarios générés automatiquement) pour les invariants financiers les plus critiques.

## Non publié — Audit critique : moteur financier, sécurité, accessibilité (2026-12-04, suite)

### Corrigé (bugs confirmés)
- **Une commande refusée/retournée/annulée affichait un faux "reste à payer"** au lieu de 0 — le client n'était plus jamais relancé pour le solde d'une commande qui ne sera pas honorée, mais l'application continuait de le compter comme dû.
- **Un trop-perçu pouvait afficher un "reste à payer" négatif.** Le trop-perçu est désormais visible séparément, jamais comme un nombre négatif trompeur.
- **Le graphique du tableau de bord regroupait les paiements par date de création de la commande**, pas par date réelle du paiement — un paiement fait 2 jours après la commande apparaissait au mauvais jour.
- **La saisie d'un montant avec espace ("20 000") ou point comme séparateur de milliers ("20.000") pour une devise sans décimales était mal interprétée** (ex. "20 000" devenait 20). Nouveau module de saisie dédié, avec rejet explicite des montants ambigus plutôt qu'une conversion silencieuse en 0.
- **La restauration d'une sauvegarde créait automatiquement une copie de sécurité non chiffrée** des données actuelles, même quand l'utilisateur protège ses propres sauvegardes par mot de passe. L'utilisateur choisit désormais explicitement s'il veut une copie de sécurité et si elle doit être chiffrée.
- **Le verrouillage après échecs de code PIN répétés était réinitialisé à chaque redémarrage de l'application.** Il est désormais conservé entre les sessions.
- Le libellé "Free Money" au Sénégal (obsolète depuis novembre 2024) remplacé par "Mixx by Yas" ; les pays UEMOA n'ont plus tous la même liste de moyens de paiement suggérés.
- Contraste insuffisant du texte secondaire en mode clair (2,56:1, sous le seuil d'accessibilité) corrigé à 4,76:1, vérifié avec un vrai navigateur.

### Ajouté
- Cinq indicateurs financiers distincts et jamais mélangés : profit net estimé (projection), marge réalisée sur ventes livrées, flux de trésorerie réel (basé sur les dates réelles des transactions), pertes confirmées liées aux échecs de livraison, valeur de stock récupéré.
- Marge brute / estimée / réelle désormais distinctes pour chaque produit et chaque ville, avec "données insuffisantes" affiché plutôt qu'un chiffre inventé quand aucune commande n'a encore été livrée.
- Chiffrement des sauvegardes renforcé à 600 000 itérations PBKDF2 (contre 100 000), avec rétrocompatibilité pour les anciennes sauvegardes.
- Validation renforcée des sauvegardes importées : doublons d'identifiants, références manquantes, devises invalides, montants de transaction invalides — tous rejetés avant toute modification des données existantes.
- Code PIN désormais protégé par PBKDF2 (au lieu d'un simple hachage SHA-256), avec mise à niveau automatique et transparente des codes PIN existants.
- Compression automatique des photos produit (redimensionnement + JPEG) pour limiter la taille de la base de données.
- Configuration de signature pour la build Android de production (`android/app/build.gradle`, voir `RELEASE.md`).
- Nouveaux documents `SECURITY.md` et `RELEASE.md`.

### Modifié
- `android:allowBackup` passé à `false` : les données de l'application ne sont plus copiées par la sauvegarde automatique d'Android, qui contournerait le chiffrement propre à l'application.
- Formulaire de commande : l'ordre de vérification à la soumission suit désormais l'ordre des étapes du formulaire.
- Plusieurs libellés du tableau de bord et des statistiques simplifiés pour rester compréhensibles par un vendeur non technique, sans perdre en précision.

## Non publié — Suggestion du moyen de paiement et alerte de doublon client (2026-12-04, suite)

### Ajouté
- Le moyen de paiement le plus utilisé est désormais pré-sélectionné automatiquement à la création d'une commande.
- Une alerte (non bloquante) s'affiche si le numéro de téléphone saisi pour un client correspond déjà à un client existant, sur la fiche client comme lors de la création rapide depuis une commande.

## Non publié — Mode simple / mode avancé (2026-12-04, suite)

### Ajouté
- Nouveau réglage "Mode d'affichage" (Simple par défaut / Avancé) dans les Réglages. Le mode simple masque les champs rarement utilisés du formulaire de commande (frais de livraison supplémentaires, dates, publicité, autres frais, notes internes) pour une saisie plus rapide.

## Non publié — Formulaire de commande en 4 étapes (2026-12-04, suite)

### Modifié
- Le formulaire de création/modification de commande est maintenant un véritable parcours en 4 étapes (Client, Produits, Livraison, Paiement) avec indicateur d'étapes cliquable et boutons Suivant/Précédent, au lieu d'une seule longue page à faire défiler.

## Non publié — Historique des statuts de commande (2026-12-04, suite)

### Ajouté
- Chaque changement de statut de livraison ou de confirmation est désormais enregistré avec sa date, et consultable sur la page d'une commande ("Historique des statuts").

## Non publié — Format de sauvegarde v3 : dépenses, zones de livraison, historique (2026-12-04, suite)

### Corrigé
- **Les sauvegardes ne contenaient plus toutes les tables** : les dépenses générales, la mémoire des tarifs de livraison par zone et l'historique des statuts (ajoutés lors d'une session précédente) étaient absents du format de sauvegarde, donc silencieusement perdus à chaque export/restauration. Format de sauvegarde relevé en version 3, avec migration automatique des anciennes sauvegardes (v1 et v2) qui recrée ces tables vides sans toucher aux données existantes.

## Non publié — Chiffrement des sauvegardes et module de dépenses (2026-12-04, suite)

### Ajouté
- Chiffrement optionnel des sauvegardes réellement intégré à l'écran "Sauvegarde" (case à cocher, mot de passe et confirmation à l'export ; détection automatique et invite de mot de passe à l'import).
- Module de dépenses générales complet (liste, création/modification/suppression, répartition par catégorie, lien optionnel vers une commande), visible depuis l'onglet "Gestion". Le tableau de bord affiche désormais le bénéfice réel après dépenses générales, en plus du profit par commande.

## Non publié — Android-only, configuration pays, automatisations (2026-12-04, suite)

### Ajouté
- Configuration initiale par pays (24 pays francophones) au premier lancement : devise, indicatif téléphonique et moyens de paiement suggérés configurés automatiquement.
- Mémorisation du tarif de livraison habituel par ville/quartier, suggéré automatiquement sur les commandes suivantes.
- Champs client : deuxième numéro, pays, repère à proximité.
- Champ produit : coût d'emballage habituel (suggéré automatiquement dans les commandes).
- Chiffrement optionnel des sauvegardes (AES-GCM via Web Crypto, mot de passe choisi par l'utilisateur) — primitives prêtes, intégration à l'écran de sauvegarde à venir.
- `AUTOMATION_RULES.md`.

### Retiré
- Toute la mécanique PWA (manifeste, service worker, invite d'installation) — l'application cible exclusivement l'APK Android.

### Modifié
- Les champs d'adresse de livraison (ville/quartier/adresse/repère) sont désormais dans l'étape "Livraison" du formulaire de commande, plus dans la sélection du client, pour éviter une double saisie.
- La quantité en catalogue est explicitement étiquetée "indicative".

## Non publié — Contre-audit et corrections supplémentaires (2026-12-04, suite)

## Non publié — Contre-audit et corrections supplémentaires (2026-12-04, suite)

### Corrigé
- **"Profit réellement encaissé" tient maintenant compte du statut réel de livraison** : les frais opérationnels (emballage, livraison, pub, autres) ne sont déduits que s'il existe une preuve qu'ils ont vraiment été engagés (commande en préparation ou au-delà, ou date d'expédition renseignée). Une commande annulée avant expédition n'affiche plus un "profit" déduisant des frais jamais dépensés.
- **Rentabilité par ville** utilise désormais le profit net complet (frais inclus), pas seulement le chiffre d'affaires moins le coût des marchandises.
- **Rentabilité par produit** intègre une part allouée des frais de commande (proportionnelle au chiffre d'affaires de chaque ligne), clairement étiquetée comme une estimation dans l'interface.
- **Validation des transactions** : impossible désormais d'enregistrer un montant négatif/nul ou un remboursement supérieur au montant net déjà encaissé — vérifié à la fois dans le formulaire et dans le repository.
- **Les anciennes sauvegardes JSON (version 1) sont de nouveau restaurables** : détection automatique et migration vers le format actuel avant restauration, au lieu d'un rejet pur et simple.
- **Manifeste PWA en français** (`lang: "fr"`) au lieu de l'anglais injecté par défaut.

### Ajouté
- `src/domain/transactions.ts` : `validateTransaction()`.
- `src/domain/backup.ts` : `migrateLegacyBackup()`, `parseBackupFile()`.
- `src/domain/profitability.ts` : `costsAreEngaged()`, `engagedOrderCosts()`.
- 23 nouveaux tests automatisés (97 au total), chacun reproduisant le problème avant correction puis vérifiant le correctif.

## Non publié — Session d'audit et refonte du moteur financier (2026-12-04)

### Ajouté
- Historique de transactions complet par commande (`Transaction[]`) : avance, paiement complémentaire, paiement intégral, remboursement partiel, remboursement total — chacun avec date, méthode, référence.
- `deliveryFeeCharged` : frais de livraison facturés au client, désormais distincts de `deliveryCost` (payé au livreur).
- `currencyCode` par commande : la devise est figée à la création, jamais réinterprétée si la devise globale change ensuite.
- `returnRecovery` : précise si un produit refusé/retourné est revendable, endommagé, perdu ou non récupéré — affecte le calcul de la perte.
- Archivage des clients (`archived: boolean`) à la place de la suppression physique.
- Indicatif pays WhatsApp configurable (`whatsappCountryCode`), normalisation et détection des numéros incomplets.
- Verrouillage automatique de l'application au passage en arrière-plan.
- Blocage temporaire de la saisie du code PIN après 5 tentatives incorrectes (30 secondes).
- Sauvegarde de sécurité automatique proposée avant toute restauration.
- Export/import JSON incluant désormais la table `counters`.
- Validation plus stricte des fichiers de sauvegarde (vérification de la forme de chaque commande, pas seulement du niveau supérieur).
- Nouveaux indicateurs : chiffre d'affaires des commandes livrées (distinct du prévisionnel), total remboursé, panier moyen, nombre de commandes résolues vs en cours.
- Documents `AUDIT.md`, `ARCHITECTURE.md`, `FINANCIAL_RULES.md`, `TEST_REPORT.md`.
- 74 tests automatisés (36 nouveaux depuis la session précédente), incluant un test réel de migration de schéma v1→v2 et un test de cycle complet sauvegarde/restauration.

### Corrigé
- **Changer la devise globale ne corrompt plus l'affichage des commandes déjà créées** (bug critique confirmé par audit).
- "Zones les plus rentables" est maintenant réellement trié par bénéfice, et non par chiffre d'affaires.
- Les taux de livraison réussie/refus/annulation ne sont plus dilués par les commandes encore en cours.
- Le tableau de bord compte désormais toutes les commandes dans une catégorie de statut visible (ajout de "En livraison" et "Annulées"), le total correspond à la somme affichée.
- Une commande refusée/retournée avec produit revendable ne compte plus automatiquement le coût du produit comme perdu.
- La suppression d'un client n'orpheline plus les commandes existantes (archivage à la place).
- Les numéros WhatsApp locaux sans indicatif pays génèrent maintenant un lien correct.

### Modifié
- `amountCollected` (nombre unique) remplacé partout par le calcul dérivé `collected()` depuis l'historique des transactions.
- Schéma Dexie passé en version 2 avec migration automatique préservant toutes les données existantes.

### Non résolu (voir AUDIT.md pour le détail)
- Aucun système de gestion de stock réel (quantité toujours déclarative).
- Aucun chiffrement des sauvegardes ni des données locales.
- Seul un APK de débogage existe — pas encore de version Release signée.
- `android:allowBackup="true"` conservé par défaut — décision produit à confirmer, pas un bug corrigé unilatéralement.

## Session précédente — voir WORKLOG.md pour l'historique complet (fondations, modules MVP, pass UI premium, packaging Android initial).
