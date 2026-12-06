# ARCHITECTURE.md — Commande Sûre

## Vue d'ensemble

Application mobile-first, **offline-first**, destinée aux vendeurs indépendants vendant via WhatsApp/Instagram/Facebook/TikTok. Fonctionne sans compte et sans connexion internet obligatoire. **Distribuée exclusivement comme APK Android** (via Capacitor, même code source React/TypeScript). La PWA a été retirée le 2026-12-04 : plus de manifeste, de service worker ni d'invite d'installation — Vite reste l'outil de compilation.

## Stack technique

| Couche | Choix | Raison |
|---|---|---|
| UI | React 19 + TypeScript + Vite | Standard, rapide, écosystème mature |
| Style | Tailwind CSS v4 | Pas de CSS séparé à maintenir, cohérence |
| État global léger | Zustand | Uniquement pour l'état UI transverse (auth, toasts) — jamais pour les données métier |
| Données locales | Dexie.js sur IndexedDB | Wrapper mature et bien documenté autour d'IndexedDB, gère les migrations de schéma proprement |
| Lecture réactive des données | `dexie-react-hooks` (`useLiveQuery`) | Les composants lisent directement la base, aucune duplication d'état |
| Composants accessibles | Radix UI (Dialog, Toast) | Primitives non stylées, standard de l'industrie (base de shadcn/ui) |
| Icônes | lucide-react | Set cohérent, tree-shakable |
| PDF / CSV | jsPDF + jspdf-autotable / PapaParse | Chargés en *lazy* (dynamic import), jamais dans le bundle initial |
| App native | Capacitor 8.x | Enveloppe WebView + accès au stockage/partage natifs, même build web |
| Répartition proportionnelle exacte | `dinero.js` (`allocate()` uniquement) | Évite la dérive d'arrondi d'un `Math.round()` naïf lors du partage d'un coût de commande entre plusieurs lignes de produits — voir `statistics.ts` et `AUDIT.md` section 7 |
| Validation structurelle | `zod/mini` (pas `zod` classique) | Schémas centralisés par entité (`domain/schemas.ts`), utilisés aux frontières de données (import de sauvegarde). La variante *mini* est utilisée spécifiquement parce qu'elle est *tree-shakable* — `zod` classique mesuré à ~25 Ko gzip supplémentaires sur l'écran Sauvegarde, `zod/mini` à ~7 Ko : un choix concret pour une cible d'utilisateurs avec des connexions lentes |
| Tests de propriétés | `fast-check` + `@fast-check/vitest` (dev uniquement) | Génère des centaines de scénarios aléatoires pour les invariants financiers critiques — jamais dans le bundle livré, voir `src/domain/financialInvariants.property.test.ts` |

## Principe directeur : un seul moteur métier

Toute la logique financière vit dans `src/domain/` (`profitability.ts`, `transactions.ts`, `statistics.ts`, `paymentStatus.ts`), **indépendante de React**. Aucun composant ne recalcule un total, un profit ou un taux par lui-même — il appelle toujours une fonction de ce dossier. Cela permet de tester ces règles sans monter la moindre interface (voir `TEST_REPORT.md`).

```
src/
  domain/        logique métier pure, testée unitairement, aucune dépendance React
  db/            schéma Dexie + repositories (accès aux données)
  features/      une page/un module par dossier (UI uniquement)
  components/    composants d'interface réutilisables
  hooks/         hooks React partagés (ex: useSettings)
  store/         état global léger (Zustand) — auth, toasts
  lib/           utilitaires transverses (export de fichiers, classes CSS)
```

## Modèle de données (Dexie, schéma v6)

| Table | Clé | Rôle |
|---|---|---|
| `settings` | `id` (singleton = 1) | Réglages de l'activité : pays, devise, sources, méthodes de paiement, thème, sécurité PIN |
| `customers` | `id` | Clients. `archived: boolean` au lieu d'une suppression physique |
| `products` | `id` | Catalogue produits |
| `orders` | `id` | Commandes, avec un historique de transactions append-only — voir `FINANCIAL_RULES.md` |
| `counters` | `name` | Compteur atomique du numéro de commande séquentiel |
| `expenses` | `id` | Dépenses générales de l'activité, indépendantes des champs de coût d'une commande |
| `deliveryZonePricing` | `id` | Mémorisation du tarif de livraison habituel par ville/quartier |
| `orderStatusHistory` | `id` | Historique des changements de statut d'une commande |

### Historique financier append-only (depuis le schéma v6)

Une transaction (`Order.transactions[]`) n'est **jamais supprimée**. Corriger une saisie erronée l'**annule** (`voidedAt`/`voidReason`) au lieu de la retirer du tableau — l'enregistrement original (montant, date, méthode, référence) reste intact et consultable pour toujours. Les fonctions de calcul (`netCollected`, `totalPaid`, `totalRefunded`) excluent automatiquement les transactions annulées de leurs totaux, sans jamais les faire disparaître de l'historique affiché. Voir `src/db/ordersRepo.ts` (`voidTransaction`), `src/domain/transactions.ts` (`validateVoid`) et `FINANCIAL_RULES.md` section 3bis.

### Migrations de schéma

Dexie gère les migrations via des déclarations de version successives (`this.version(N).stores({...}).upgrade(tx => ...)`). **Chaque migration doit préserver les données existantes** — jamais de perte ni de réinitialisation silencieuse. La migration v1→v2 (ajout de l'historique de transactions, de la devise par commande, des frais de livraison séparés) convertit automatiquement l'ancien champ `amountCollected` en une transaction initiale, sans perte. Voir `src/db/schema.ts` et son test associé `src/db/migration.test.ts`, qui simule une vraie base v1 et vérifie la conversion.

**Règle pour les futures migrations :** toujours écrire un test qui seed une base dans l'ancien format, ouvre la nouvelle version, et vérifie que rien n'est perdu — avant de considérer une migration comme terminée.

## Stratégie hors-ligne

Aucune dépendance réseau pour fonctionner : toutes les lectures/écritures passent directement par IndexedDB. L'app native charge tous ses fichiers localement (bundle web copié dans l'APK via `npx cap sync android`) — aucun service worker n'est nécessaire ni présent (retiré le 2026-12-04, voir `CHANGELOG.md`).

## Stock : indicatif pour l'instant, extensible plus tard

`Product.quantity` est un champ **déclaratif**, saisi et corrigé manuellement — jamais déduit automatiquement à la création d'une commande, jamais ajusté par une annulation ou un retour. L'interface l'étiquette explicitement "indicative" pour ne jamais laisser croire à un vrai suivi de stock.

Si un vrai système de stock est implémenté plus tard, le point d'extension recommandé est :
- une nouvelle table `stockMovements` (`id`, `productId`, `type: 'entry' | 'sale' | 'return' | 'adjustment'`, `quantity`, `orderId?`, `date`) ;
- `Product.quantity` deviendrait alors une valeur **calculée** (somme des mouvements) plutôt que stockée directement, ou resterait un cache mis à jour par ces mouvements ;
- la création d'une commande ajouterait un mouvement `sale` par ligne, l'annulation/retour un mouvement `return` — à condition de garantir qu'un même événement ne génère jamais deux mouvements (voir le risque de double déduction mentionné dans le brief).

Rien de tout cela n'existe aujourd'hui — c'est une note d'architecture, pas une fonctionnalité en cours.

## Sécurité — ce qui est vrai et ce qui ne l'est pas

Un code PIN à 4 chiffres (haché SHA-256 avec sel, jamais stocké en clair) protège l'accès à l'interface. **Ce code ne chiffre pas les données IndexedDB.** Quelqu'un ayant un accès direct au système de fichiers de l'appareil (root, sauvegarde ADB) pourrait lire les données sans connaître le PIN. L'application ne prétend jamais le contraire. Mesures en place :
- Verrouillage automatique au passage en arrière-plan (`visibilitychange`).
- Blocage temporaire après 5 tentatives de code incorrectes (30 secondes).
- Aucun chiffrement des sauvegardes JSON exportées pour l'instant (amélioration possible, non implémentée).

## Devise par commande, pas globale

Chaque commande fige sa devise à la création (`currencyCode`). Changer la devise dans les réglages n'affecte que les **nouvelles** commandes. Les agrégations (tableau de bord, statistiques) ne mélangent jamais deux devises : seules les commandes dans la devise actuellement configurée sont additionnées, et le nombre de commandes exclues est affiché. Détails complets dans `FINANCIAL_RULES.md`.

## Packaging Android (Capacitor)

Même build web (`npm run build`) copié dans un projet Android natif (`android/`) via `npx cap sync android`. Toolchain nécessaire (Java 21, Android SDK) et procédure documentée dans `scripts/setup-android-sdk.sh` et `scripts/build-android.sh`. Seul un **APK debug** a été produit à ce jour — voir `AUDIT.md` (A14) pour ce qu'il reste à faire avant une distribution commerciale (signature release).

## Tests

Tests unitaires et d'intégration avec Vitest + `fake-indexeddb` (simule une vraie IndexedDB sans navigateur) + Testing Library pour un test de rendu complet de l'app. Détails et résultats réels dans `TEST_REPORT.md`.
