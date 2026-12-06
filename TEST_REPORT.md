# TEST_REPORT.md — Commande Sûre

> **DOCUMENT HISTORIQUE — exécution du 2026-12-04.** Les nombres et résultats ci-dessous décrivent
> l'état de la suite à cette date et **ne valident pas la 1.4.0 / versionCode 16 actuelle**. Voir
> `RELEASE_1.4.0_NOTES.md` pour l'état de validation de la version courante. Conservé tel quel comme
> archive, sans modification du corps.

Résultats réels de la dernière exécution (`npx vitest run`), le 2026-12-04. Aucun résultat n'est inventé — cette commande a été exécutée dans l'environnement de développement et sa sortie est reproduite ci-dessous, résumée par fichier.

```
Test Files  35 passed (35)
     Tests  290 passed (290)
```

**Mise à jour (mission "REUSE EXISTING OPEN-SOURCE PROJECTS") :** 49 tests supplémentaires.
- `statistics.test.ts` (2) : reproduit la dérive d'arrondi réelle (100 réparti en trois tiers égaux donnait 99, pas 100) puis prouve la correction via `dinero.js` `allocate()`.
- `schemas.test.ts` (19, nouveau) : chaque schéma Zod (`zod/mini`) testé avec des cas valides et invalides réels pour les 7 entités (Transaction, Customer, Product, Order, Expense, DeliveryZonePricing, Settings).
- `backup.test.ts` (+3) : prouve que des lacunes réelles de l'ancienne validation superficielle (prix négatif, champ requis manquant) sont désormais détectées.
- `transactions.test.ts` (+7) : historique append-only — une transaction annulée reste dans le tableau avec ses champs d'origine intacts, est exclue des totaux, double-annulation refusée, annulation d'un paiement dont un remboursement dépend refusée.
- `ordersRepo.test.ts` (+3) : mêmes garanties vérifiées avec une vraie base de données (pas seulement des fonctions pures).
- `migration-v6.test.ts` (1, nouveau) : migration réelle v5→v6, backfill `voidedAt: null` sans toucher aux montants existants.
- `financialInvariants.property.test.ts` (16, nouveau, `fast-check`) : 10 invariants financiers de la mission, chacun vérifié sur 300 scénarios générés aléatoirement (≈4 800 cas au total) — zéro contre-exemple.

**Note méthodologique :** `npx tsc --noEmit` seul ne vérifie rien dans ce projet (le `tsconfig.json` racine n'a que des références). Seul `npm run build` (`tsc -b`) type-vérifie réellement tout le code — utilisé pour tous les contrôles ci-dessus.

**Mise à jour (audit "CRITICAL FIXES AND QUALITY IMPROVEMENTS") :** 95 tests supplémentaires, tous exécutés et passants, reproduisant chaque bug confirmé AVANT sa correction (jamais l'inverse) :
- `src/domain/currencyParser.test.ts` (26) — tous les formats de saisie cités dans la mission (espaces normaux/insécables/insécables fines, séparateurs répétés, XOF/XAF/GNF/EUR/USD), y compris les cas invalides qui doivent être rejetés.
- `src/domain/financialAuditScenarios.test.ts` (14) — les 12 scénarios financiers nommés dans la Priorité 11 de la mission, reproduits avec les montants exacts donnés.
- `src/domain/profitability.test.ts`, ajouts (18) — reproduction exacte des exemples numériques de la Priorité 1.1/1.2/1.5 (100000/30000/REFUSÉE → 0 restant dû ; 50000/60000 → trop-perçu de 10000 ; indicateurs A-E).
- `src/domain/statistics.test.ts`, ajouts (5) — marge brute/estimée/réelle distinctes, "données insuffisantes" (null) plutôt qu'un 0 inventé.
- `src/domain/dashboardSeries.test.ts` (4) — un paiement fait 2 jours après la création de la commande apparaît bien à sa propre date.
- `src/domain/backup.test.ts`, ajouts (6) — doublons d'ID, références invalides, devise invalide, montant de transaction invalide, tous rejetés.
- `src/domain/backupEncryption.test.ts`, ajouts (2) — 600 000 itérations PBKDF2, et rétrocompatibilité avec un fichier chiffré réel à 100 000 itérations (reproduit octet pour octet, pas simulé).
- `src/domain/pin.test.ts`, réécrit (6) — PBKDF2 + vérification d'un hash legacy authentique (SHA-256 simple reproduit directement), avec détection de la nécessité de mise à niveau.
- `src/db/migration-v5.test.ts` (1) — migration réelle v4→v5 sur une base simulée.
- `src/features/auth/PinEntry.test.tsx` (4) — verrouillage persistant : un nouveau montage du composant avec un verrouillage déjà enregistré en base reste verrouillé (simulation d'un redémarrage de l'app).
- `src/features/backup/BackupPage.test.tsx` (3, nouveau) — rendu React réel prouvant qu'aucune sauvegarde de sécurité n'est écrite si l'utilisateur refuse, et qu'elle est bien chiffrée seulement si l'utilisateur le demande explicitement.
- `src/domain/countries.test.ts` (5, nouveau) — Sénégal contient "Mixx by Yas" et plus "Free Money" ; les pays UEMOA n'ont plus tous la même liste.
- `src/lib/imageResize.test.ts` (5) — mathématiques de redimensionnement ; le pipeline complet (FileReader + canvas + JPEG) est vérifié séparément via un vrai moteur Chromium (`scripts/verify-image-resize.mjs`), jsdom ne pouvant pas simuler le canvas.
- `src/features/orders/OrderFormPage.test.tsx`, ajouts (2) — l'ordre de validation à la soumission suit l'ordre des étapes du formulaire.

Vérifications supplémentaires exécutées dans la même session, avec un vrai moteur Chromium (Playwright), pas seulement en théorie :
- `scripts/verify-contrast.mjs` : contraste du texte secondaire sur le CSS Tailwind réellement compilé — 4.76:1 en mode clair, 7.66:1 en mode sombre (seuil WCAG AA : 4.5:1).
- `scripts/verify-image-resize.mjs` : une image 2000×1500 (2,16 Mo) réellement générée est compressée à 800×600 (9,9 Ko), ratio d'aspect préservé.
- Build Android release signé réel (`./gradlew assembleRelease`) avec un keystore de test, vérifié non-debuggable (`aapt dump badging`) et correctement signé (`apksigner verify`), puis le keystore de test supprimé.

**Mise à jour (suggestion de moyen de paiement + alerte de doublon client) :** `src/domain/paymentMethodStats.test.ts` (3 tests), `src/domain/duplicateCustomer.test.ts` (5 tests), `src/features/customers/CustomerFormPage.test.tsx` (nouveau, 2 tests), et un cas supplémentaire dans `OrderFormPage.test.tsx` — tous exécutés avec un rendu React réel pour la partie UI, pas seulement une relecture du code.

**Mise à jour (mode simple / mode avancé) :** `src/db/migration-v4.test.ts` (nouveau, migration réelle v3→v4) et 2 cas supplémentaires dans `OrderFormPage.test.tsx` prouvant que le mode simple masque bien les champs avancés et que le mode avancé les affiche tous — vérifié par rendu réel, pas seulement par relecture du code.

**Mise à jour (formulaire de commande en 4 étapes) :** 5 tests supplémentaires dans `src/features/orders/OrderFormPage.test.tsx` (rendu React réel, pas seulement une relecture du code) prouvant que l'étape 1 s'affiche seule au départ, que Suivant/Précédent déplacent d'une étape à la fois, qu'un clic sur une pastille d'étape y saute directement, qu'une soumission sans produit renvoie à l'étape Produits sans rien créer, et qu'un parcours complet des 4 étapes crée réellement la commande en base et ouvre sa fiche.

**Mise à jour (historique des statuts de commande) :** 4 tests supplémentaires dans `src/db/ordersRepo.test.ts` prouvant que chaque changement de statut (livraison/confirmation) est bien enregistré avec ses valeurs avant/après, qu'une mise à jour sans changement de statut n'ajoute rien, et que la création d'une commande n'invente pas d'historique initial.

**Mise à jour (format de sauvegarde v3) :** 6 tests supplémentaires dans `src/domain/backup.test.ts` prouvant que la migration v2→v3 et la migration v1→v3 préservent réellement les données existantes et complètent les nouvelles tables (dépenses, zones de livraison, historique) avec des tableaux vides plutôt que de les perdre. `npx tsc --noEmit` et `npm run build` (incluant `tsc -b`, plus strict, qui a détecté un dépassement de la limite de tables de la surcharge `db.transaction` de Dexie) vérifiés après coup.

**Mise à jour (contre-audit) :** 23 tests supplémentaires ajoutés pour les 5 points signalés par l'utilisateur (`src/domain/transactions.test.ts` est nouveau ; `profitability.test.ts`, `statistics.test.ts`, `backup.test.ts` ont chacun de nouveaux blocs). Chaque bug a d'abord été reproduit par un test qui échouait, avant d'être corrigé — voir `AUDIT.md` section 6 pour le détail et les preuves.

**Mise à jour (mission Android-only) :** 14 tests supplémentaires : `src/domain/deliveryPricing.test.ts` (mémoire des tarifs par zone), `src/domain/backupEncryption.test.ts` (chiffrement AES-GCM — rondtrip, mot de passe erroné, sel différent à chaque fois), `src/db/migration-v3.test.ts` (migration réelle v2→v3 sur une base simulée), `src/features/onboarding/CountrySetup.test.tsx` (sélection de pays configure réellement devise/indicatif/moyens de paiement, et confirme qu'une sélection CEMAC n'aboutit jamais à XOF).

Vérifications complémentaires exécutées dans la même session :
- `npx tsc --noEmit -p tsconfig.app.json` → aucune erreur.
- `npm run build` → build de production réussi.
- Build Android (`gradlew assembleDebug`) → réussi (voir `WORKLOG.md`).

## Couverture par fichier

| Fichier | Nombre de tests | Ce qu'il vérifie |
|---|---|---|
| `src/App.test.tsx` | 1 | Rendu complet de l'application avec une fausse IndexedDB (simule un vrai navigateur au premier lancement) |
| `src/db/migration.test.ts` | 1 | **Migration de schéma v1→v2** : seed d'une vraie base au format legacy (avec `amountCollected`, sans devise ni transactions), vérifie la conversion automatique sans perte et la préservation du compteur de commandes |
| `src/db/backupRepo.test.ts` | 2 | **Scénario F (sauvegarde/restauration)** : cycle complet avec plusieurs commandes/clients/produits/compteurs/transactions ; rejet d'un fichier corrompu sans toucher aux données existantes |
| `src/domain/money.test.ts` | 14 | Arithmétique entière sans virgule flottante, affichage "FCFA", séparation par devise (`splitByCurrency`) |
| `src/domain/pin.test.ts` | 4 | Hachage/vérification du code PIN, unicité du sel |
| `src/domain/paymentStatus.test.ts` | 7 | Statut de paiement dérivé de l'historique de transactions, y compris après remboursement |
| `src/domain/statistics.test.ts` | 9 | Taux calculés sur commandes résolues uniquement, classement des zones par bénéfice (pas chiffre d'affaires), panier moyen |
| `src/domain/profitability.test.ts` | 15 | Moteur financier complet : total à payer, coût des marchandises, profits estimé/réel, perte selon le devenir du produit retourné |
| `src/domain/missionScenarios.test.ts` | 17 | **Scénarios A à E mandatés**, avec les montants exacts fournis dans la mission |
| `src/domain/backup.test.ts` | 4 | Validation de la structure d'un fichier de sauvegarde, y compris détection d'un fichier corrompu |
| `src/domain/whatsapp.test.ts` | 5 | Normalisation du numéro avec indicatif pays, détection d'un numéro implausible |

## Détail des scénarios mandatés (fichier `missionScenarios.test.ts`)

- **Scénario A** (livrée, payée intégralement) : total 21 500, profit net estimé 12 000, profit réel 12 000, statut "paid". ✅
- **Scénario B** (avance, en attente) : encaissé 5 000, reste à payer 15 000, profit réel **-3 000** (correctement négatif, pas confondu avec un bénéfice). ✅
- **Scénario C** (refusée, produit revendable) : perte limitée aux frais de livraison (1 000), le coût du produit n'est pas compté. ✅
- **Scénario D** (retournée, endommagée, remboursée) : encaissé net 0 après remboursement intégral, perte = coût produit + livraison non récupérée = 7 200. ✅
- **Scénario E** (paiements multiples + remboursement partiel) : encaissé net 18 000 après deux avances, un paiement et un remboursement partiel ; reste à payer 2 000. ✅
- **Scénario F** (sauvegarde/restauration) : voir `backupRepo.test.ts` — cycle complet vérifié avec de vraies données Dexie. ✅

## Ce qui n'est PAS encore testé (limitations honnêtes)

- **Aucun test sur un appareil Android physique** — l'APK compile et son manifeste a été vérifié (`aapt dump badging`), mais le comportement réel des plugins natifs (Filesystem, Share) n'a pas pu être observé faute de device dans cet environnement.
- **Pas de test automatisé de bout en bout en mode hors-ligne réel** (coupure réseau simulée) — seule l'absence de dépendance réseau dans le code a été vérifiée par lecture.
- **Pas de test de charge** (grand nombre de commandes) — non demandé, non prioritaire pour l'usage visé.
- Le stock n'a pas de tests dédiés car **aucun système de stock réel n'existe encore** (voir `AUDIT.md` A11) — à écrire si/quand il sera implémenté.
