# RELEASE_1.4.0_NOTES.md — Commande Sûre 1.4.0 (versionCode 16) — passe corrective finale (2026-12-06)

Ceci est le document de référence de **cette passe**, et le seul qui décrit l'état de validation de la
**1.4.0 / versionCode 16**. Les rapports antérieurs (`FINAL_RELEASE_VERIFICATION.md`,
`RELEASE_1.2.0_REPORT.md`, `TEST_REPORT.md`) sont des archives de la 1.2.0 (ou antérieur) et sont
explicitement marqués comme tels — leurs chiffres ne doivent jamais être cités comme une validation
de la 1.4.0.

## 1. Identité Android — configuration source vérifiée (aucun APK dans ce livrable)

Le ZIP source livré ne contient **aucun APK** : la génération de l'APK final est la responsabilité
d'un autre agent, à partir de ce ZIP. Tout ce qui suit dans cette section est vérifié depuis la
**configuration source** (incluse dans le ZIP), pas depuis un binaire.

| Champ | Valeur | Source vérifiée (dans le ZIP) |
|---|---|---|
| Application ID | `com.commandesure.app` | `android/app/build.gradle` (`applicationId`, `namespace`), `capacitor.config.ts` (`appId`) |
| versionName | `1.4.0` | `android/app/build.gradle`, `package.json` (+ `package-lock.json` racine) |
| versionCode | `16` | `android/app/build.gradle` (`versionCode 16`) |

Un fichier APK existait séparément dans l'espace de travail, hors ZIP
(`src/commande-sure-1.4.0-versionCode16-release.apk`, fourni avec l'archive source). Les propriétés
binaires relevées dessus à titre informatif sont documentées en §6 — avec leurs limites exactes.

## 2. Périmètre de cette passe — corrections + documentation uniquement

- **Corrigé :** cas limite `voidedAt = 0` (faux en JS mais horodatage d'annulation valide).
  `src/domain/transactions.ts` (`validateVoid` : `if (target.voidedAt)` → `if (target.voidedAt != null)`) et
  `src/features/orders/TransactionPanel.tsx` (`Boolean(transaction.voidedAt)` → `transaction.voidedAt != null`).
  Balayage complet de `src/` : aucune autre vérification de vérité sur `voidedAt` ne subsiste.
- **Corrigé (documentation) :** `SECURITY.md` §3 réécrit pour refléter l'implémentation réelle (sauvegardes
  automatiques chiffrées AES-256-GCM, clé appareil via stockage sécurisé Android — voir §5 ci-dessous).
  Chemins réels utilisés : `src/lib/autoBackup.ts`, `src/lib/autoBackupKey.ts`
  (la demande parlait de `src/services/…`, qui n'existe pas dans ce projet).
- **Corrigé (documentation) :** `.maestro/README.md` — l'ancien bug « Suivant » de l'assistant, décrit
  comme CONFIRMÉ, est corrigé dans le code livré (`type="button"` partout + `e2e/order-wizard.spec.ts`).
- **Ajouté (tests, non exécutés ici) :** 3 tests `transactions.test.ts` + 1 test `ordersRepo.test.ts` pour
  `voidedAt = 0` ; oracles du property-test alignés sur `!= null`.
- **Ajouté (Maestro, NON EXÉCUTÉ) :** `.maestro/flows/14_android_refund.yaml` (remboursement partiel
  déterministe, 7 vérifications, sans changer les règles métier).
- **Release docs :** entrée `CHANGELOG.md` 1.4.0 ; bandeaux « historique » sur `FINAL_RELEASE_VERIFICATION.md`,
  `RELEASE_1.2.0_REPORT.md`, `TEST_REPORT.md` ; `package-lock.json` racine 1.2.0 → 1.4.0.
- **Non modifié :** calculs financiers, règles métier, schémas/migrations DB, formats de sauvegarde,
  fonctionnalités, logique métier (liste exacte des fichiers touchés en §8).

## 3. Bugs corrigés

1. `validateVoid` acceptait la seconde annulation d'une opération annulée à `voidedAt = 0` (test `== null`
   manquant). Conséquence sans le correctif : une opération annulée pouvait être annulée deux fois.
2. `TransactionPanel` affichait une opération annulée à `voidedAt = 0` comme active (montant non barré,
   pas de mention « Annulée le », bouton « Annuler » toujours proposé).
3. Documentation `SECURITY.md` §3 fausse (affirmait l'absence de chiffrement des sauvegardes automatiques,
   contredite par `autoBackup.ts`/`autoBackupKey.ts`/leurs tests).
4. Documentation release obsolète (wizard, rapports présentables comme validation 1.4.0).

## 4. Tests EXÉCUTÉS dans cet environnement (réels, pas affirmés)

Cet environnement ne fournit aucun shell, aucun Node.js, aucun JDK/SDK Android, aucun émulateur
(voir §5). Tout ce qui suit a été **réellement exécuté** ici, d'une autre manière :

1. **Logique corrigée, vrai code transpilé (13/13 OK).** `src/domain/transactions.ts` + `src/domain/types.ts`
   réels, assemblés par esbuild-wasm et exécutés : `isActiveTransaction(voidedAt=0) === false`,
   `isActiveTransaction(null) === true`, `validateVoid(voidedAt=0)` rejeté avec l'erreur exacte,
   `validateVoid` actif accepté, `netCollected`/`totalPaid`/`totalRefunded` excluent `voidedAt=0`, +
   contrôle syntaxique des 4 fichiers édités (2 sources, 2 tests). Fichier de preuve :
   `scratch/void-check-bundle.mjs` (hors livrable).
2. **Module livré, exécuté dans la page (4/4 OK).** Le miroir preview retranspilé
   (`src/preview/src/domain/transactions.js`, généré depuis la source corrigée) importé en direct dans
   la page : mêmes 4 assertions `voidedAt = 0` vérifiées sur l'artefact réellement servi.
3. **Interface réelle, DOM vivant (OK).** Commande de la preview : transaction `voidedAt: 0` injectée
   en base → la fiche affiche « Annulée le 01/01/1970 — test zéro » et **aucun** bouton « Annuler » sur
   cette ligne ; ligne de test supprimée ensuite (base restaurée à l'identique, vérifié par relecture).
   Capture d'écran automatisée non réalisable ici (l'assistant de capture n'a pas abouti — import
   réseau resté sans réponse) ; vérification par DOM (`getBoundingClientRect`-compatible, pas un
   simple instantané).
4. **Fichier APK de référence, inspecté séparément (informatif, hors ZIP).** Le fichier
   `src/commande-sure-1.4.0-versionCode16-release.apk` (fourni séparément avec l'archive source,
   **absent du ZIP livré**) a été parsé : package/version/code conformes à la source, extraction
   CRC-validée. Statut exact et limites en §6 — ceci n'est ni un APK livré, ni un APK nouvellement
   construit, ni une validation de signature d'un nouveau build.

## 5. Tests NON exécutés — raisons exactes (aucun résultat inventé)

- `npm ci`, `tsc -b`/`vite build`, `oxlint`, `vitest` (dont les 4 nouveaux tests de régression),
  `playwright test` (dont `e2e/refunds.spec.ts` et `e2e/order-wizard.spec.ts`), `npx cap sync`,
  `./gradlew assembleDebug/assembleRelease`, suite Maestro (13 flows existants + nouveau
  `14_android_refund.yaml`) : **impossibles ici — aucun shell/processus, aucun Node.js, aucun
  JDK/SDK Android, aucun émulateur (pas de KVM), aucun binaire Maestro dans cet environnement
  d'agent (outils disponibles : fichiers + exécution JS navigateur uniquement).**
- Versions requises quand ce sera exécuté ailleurs : **Node.js 22** (cf. `.github/workflows/android-e2e.yml`),
  **JDK 21** + SDK via `scripts/setup-android.sh`.
- À exécuter avant toute publication : pipeline GitHub Actions existante
  (`.github/workflows/android-e2e.yml`) ou machine de développement réelle. Les 4 nouveaux tests
  vitest et le flow Maestro `14_android_refund.yaml` sont écrits pour s'y exécuter tels quels.

## 6. APK et signature — fichier de référence séparé, PAS un livrable de cette passe

- **Le ZIP source livré ne contient aucun APK.** La génération de l'APK final release est la
  responsabilité exclusive d'un autre agent, à partir de ce ZIP. Aucun APK n'a été généré ici,
  aucune clé de signature n'a été créée, la configuration de signature Android n'a pas été modifiée.
- **Fichier de référence fourni séparément** (traçabilité uniquement, pas un artefact construit ici) :
  `src/commande-sure-1.4.0-versionCode16-release.apk` — présent dans l'espace de travail avec
  l'archive source reçue (4 104 266 octets, 498 entrées, signature v2 uniquement, pas de signature
  v1 JAR — configuration Gradle moderne normale). Il est joint à la réponse comme **fichier séparé**,
  à l'identique (ni modifié, ni reconstruit) ; son chemin exact dans l'espace de travail est
  `src/commande-sure-1.4.0-versionCode16-release.apk`.
- **Observations relevées sur ce fichier de référence** (informatives pour l'agent APK, qui devra
  re-vérifier sur l'APK qu'il construira lui-même) : manifeste binaire
  (`package = com.commandesure.app`, `versionCode = 16`, `versionName = 1.4.0`, conformes à la
  configuration source ci-dessus) ; empreinte SHA-256 du certificat de signature (bloc de signature
  v2, premier certificat, parsé en DER) :
  `7C:CE:4D:BF:CD:05:72:D2:40:0B:FE:5C:09:D4:8E:54:3D:61:9A:04:9F:39:41:A7:F5:94:95:43:62:37:A3:AB`,
  identique à la valeur documentée pour les builds 1.2.0. Ceci décrit **ce fichier de référence
  uniquement** : ce n'est pas la vérification de signature d'un APK nouvellement construit, et
  l'agent APK doit re-vérifier package/version/signature sur son propre artefact.
- **Aucun nouveau build release produit ici** (pas de chaîne Gradle/Node dans cet environnement).
- Keystore d'origine : **absent** de l'espace de travail (par conception : `keystore.properties`
  gitignoré, voir `RELEASE.md`/`build.gradle`). Aucun keystore de remplacement n'a été généré.
  **Aucun secret/clé n'a été exposé, lu ou manipulé** (il n'y en a aucun dans le dépôt).

## 7. Fichiers modifiés (liste complète)

Sources : `src/domain/transactions.ts`, `src/features/orders/TransactionPanel.tsx`.
Tests : `src/domain/transactions.test.ts`, `src/db/ordersRepo.test.ts`,
`src/domain/financialInvariants.property.test.ts` (oracles).
Docs : `SECURITY.md`, `CHANGELOG.md`, `package-lock.json` (version racine),
`FINAL_RELEASE_VERIFICATION.md` (bandeau), `RELEASE_1.2.0_REPORT.md` (bandeau),
`TEST_REPORT.md` (bandeau), `.maestro/README.md`, `.maestro/flows/14_android_refund.yaml` (nouveau),
`RELEASE_1.4.0_NOTES.md` (ce fichier, nouveau).
Pipeline CI (passe complémentaire, même jour — voir §9) : `.github/workflows/android-e2e.yml`
(fiabilisation du verdict Maestro : codes de sortie capturés, validation stricte du rapport JUnit).

## 8. Confirmation — calculs et règles métier intacts

Aucune formule financière, aucune règle de validation métier, aucun schéma/migration, aucun format de
sauvegarde, aucune fonctionnalité n'a été modifié : les deux seuls changements de code portent sur des
**conditions de statut d'annulation** (`voidedAt != null` au lieu d'un test de vérité), sans toucher
aux montants, totaux, plafonds de remboursement (`validateTransaction`), ni à `addTransaction` /
`voidTransaction` elles-mêmes. `isActiveTransaction` (déjà en `== null`) et tous ses consommateurs
(`netCollected`, `totalPaid`, `totalRefunded`, `RefundSheet`, migrations, `backup.ts`) sont inchangés.
La passe complémentaire (§9) ne touche que le workflow CI et le présent document : aucun code
applicatif, aucun CSS, aucun schéma, aucune version, aucun package ID.

## 9. Passe complémentaire (même jour) — pipeline Maestro + précision APK

Application gelée : uniquement documentation et pipeline de test, sur demande explicite.

1. **`.github/workflows/android-e2e.yml` — verdict Maestro fiabilisé.** Le `maestro test … || true`
   avalait le vrai code de sortie ; le verdict final (`grep -q "<failure"`) ignorait `<error>`, les
   rapports manquants/vides/invalides, les tests skippés et les exécutions à zéro test — un crash
   Maestro sans rapport passait vert. Désormais : codes de sortie `adb install` + `maestro` capturés
   (vers `$GITHUB_ENV` et `maestro-report/exit-codes.env`, inclus dans l'artefact `maestro-report/`),
   uploads conservés en `if: always()`, et une étape « Validate Maestro results » (Python strict)
   échoue si : code Maestro ≠ 0, install ≠ 0, rapport manquant/vide/XML invalide, zéro `<testcase>`,
   ou présence de `<failure>`/`<error>`/`<skipped>` (les skips échouent volontairement : cette
   validation exige l'exécution réelle de chaque flow). Vérifié ici : workflow YAML parsé sans erreur
   (17 étapes intactes) et règles du verdict simulées sur 10 cas synthétiques (pass, failure, error,
   skipped, zéro test, manquant, vide, invalide, exit Maestro ≠ 0, exit install ≠ 0) — 10/10
   conformes. Le Python embarqué lui-même et la CI complète restent non exécutables ici (pas de
   runner/shell) : à valider sur GitHub Actions.
2. **Présent document — incohérence APK corrigée.** Les formulations laissaient entendre que
   `src/commande-sure-1.4.0-versionCode16-release.apk` faisait partie du livrable ou qu'un APK avait
   été construit/vérifié comme release : §1/§4/§6 réécrites — configuration source (dans le ZIP)
   distinguée des propriétés binaires observées sur le fichier de référence fourni séparément
   (hors ZIP, joint à part, à l'identique), sans affirmation de build ni de vérification de
   signature d'un nouvel artefact.
