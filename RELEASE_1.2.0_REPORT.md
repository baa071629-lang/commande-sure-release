# Commande Sûre 1.2.0 — Release Audit & Fix Report

> **DOCUMENT HISTORIQUE — 1.2.0 / versionCode 11–12 uniquement.** Résultats d'exécution, nombres de
> tests et artefacts ci-dessous valent pour la 1.2.0 à sa date et **ne valident pas la 1.4.0 /
> versionCode 16 actuelle**. Voir `RELEASE_1.4.0_NOTES.md` pour l'état de validation de la version
> courante. Conservé tel quel comme archive, sans modification du corps.

Signed release APK produced: **`release/commande-sure-1.2.0-versionCode12-release.apk`** (3.7 MB)
versionName `1.2.0` · versionCode `12` · package `com.commandesure.app`

Signing key: the existing production keystore (`release-keystore/commande-sure-release.jks`) — **never changed**. Verified: APK signer SHA-256 `7C:CE:4D:...:A3:AB` matches the keystore's own certificate exactly (identical across versionCode 11 and 12).

Test suite: **521/521 passing** (`npx vitest run`, 45 files). Production build/type-check (`npm run build`, real `tsc -b`): **clean, zero errors**. Release APK: `assembleRelease` **BUILD SUCCESSFUL**.

---

## Addendum — second round (versionCode 12): externally-proposed fixes, independently verified

A set of corrections was proposed externally (not written by me) against the exported `1.2.0` source, summarized in a `FIXES_1.2.0.md` the author supplied. Per this project's standing rule, **nothing was merged on the strength of that summary alone** — every changed file was diffed line-by-line against the live source, reasoned about independently, and cross-checked against the test suite before acceptance. One claim's test expectations were stale and had to be updated (not the underlying fix); one change was accepted only in modified form; everything else was verified correct and merged as-is. 8 new regression tests were added for the highest-value fixes.

**Most significant finding**: the external review caught a **real regression in my own earlier work this session**. When Issue 1/2 added required `currencyCode`/`currencyAssumed` fields to `Product`/`DeliveryZonePricing`, I updated the live-database Dexie migration (v8) but missed the *separate* backup-file-import path (`parseBackupFile` → `findBackupIntegrityIssues` in `src/domain/backup.ts`): a genuine, previously-exported v1.2.0-era backup whose products/zones predate those fields would have been **wrongly rejected** as corrupted when a seller tried to restore it. Fixed by extending the existing backfill pattern (already used for `archived`) to cover every field added after each format was in active use, on every parse path. Verified with a new dedicated test (`backup.test.ts`) reproducing exactly that scenario.

Other accepted fixes: `isActiveTransaction` no longer misreads `voidedAt: 0` as active; `productProfitability` now allocates the billed `deliveryFeeCharged` the same way `estimatedNetProfit`/area/source already do (closing a second cross-screen profit inconsistency I'd missed, on top of the cost-basis one from Issue 8); `updateOrder`'s status write and its audit-history entry are now one atomic transaction; `addTransaction` rejects a *new* payment on an already-closed order (refund-only, matching `outstandingAmount`'s own "0 for a closed order" rule); `OrderFormPage`/`CustomerFormPage`/`ProductFormPage`/`ExpenseFormPage` no longer silently create a duplicate record when editing a URL whose target was deleted; double-submit guards on the order form and transaction panel; stale order-source/payment-method/filter state now re-syncs instead of sticking to a removed option; PIN lockout's failed-attempt counter now actually resets once the lockout window elapses (previously one wrong digit after expiry re-triggered an immediate lockout from the stale count); an unused, overly-broad `external-path` FileProvider entry exposing the whole external storage root was removed (dead code — nothing used it); `scripts/setup-android-sdk.sh` now installs SDK 36 to match what the project has actually required all along (it was silently relying on Gradle's auto-download before).

**One change deliberately NOT merged as proposed**: the CSV/PDF export switch from `formatMoney()` to plain decimal strings was accepted for the **CSV** export only (correct there — a separate `devise` column already disambiguates currency per row, and spreadsheets need summable numbers). For the **PDF** report, which has no per-row currency column, I kept `formatMoney()` — switching it too would have made a multi-currency seller's PDF ambiguous (is "15000" XOF or EUR?).

Files touched this round: `transactions.ts`, `schemas.ts`, `statistics.ts`, `profitability.ts`, `backup.ts`, `ordersRepo.ts`, `OrderFormPage.tsx`, `TransactionPanel.tsx`, `OrderDetailPage.tsx`, `OrdersListPage.tsx`, `DeliveriesPage.tsx`, `PinEntry.tsx`, `CustomerFormPage.tsx`, `ProductFormPage.tsx`, `ExpenseFormPage.tsx`, `DashboardPage.tsx`, `StatsPage.tsx`, `BackupPage.tsx`, `AppLayout.tsx`, `SimpleBarChart.tsx`, `package.json`, `scripts/setup-android-sdk.sh`, `file_paths.xml`. New/extended tests: `backup.test.ts` (+2, including the critical regression test), `statistics.test.ts` (+1), `ordersRepo.test.ts` (+5), `PinEntry.test.tsx` (+1).

---

## PART 1 — Financial data and currency integrity

| # | Issue | Fix | Files |
|---|---|---|---|
| 1 | `Product` had no `currencyCode` — amounts silently reinterpreted under the app's current currency | Added `currencyCode`/`currencyAssumed` fields; Dexie v8 migration backfills from settings with `currencyAssumed: true` flag; `ProductFormPage` gets a currency selector + change-confirmation dialog; `CatalogPage` formats every product in its OWN currency with a "needs verification" banner; `ItemsEditor` refuses to select a currency-mismatched catalog product | `types.ts`, `schema.ts` (v8), `schemas.ts`, `ProductFormPage.tsx`, `CatalogPage.tsx`, `ItemsEditor.tsx` |
| 2 | `DeliveryZonePricing` had no currency — a new order's fee could overwrite a different currency's remembered tariff for the same zone | Added `currencyCode`; a tariff is now identified by city+neighborhood+**currency**; v8 migration backfills; `normalizeZoneKey`/`findZonePricing`/`recordZoneUsage` made currency-aware | `types.ts`, `schema.ts`, `deliveryPricing.ts`, `deliveryZonePricingRepo.ts`, `OrderFormPage.tsx` |
| 3 | **(CRITICAL)** `ExpenseFormPage` loaded an expense in its own currency but saved it in whatever currency was currently selected app-wide | Local `currencyCode` state preserved through validation/save for an existing expense; only NEW expenses adopt the current app currency; warning banner when they differ | `ExpenseFormPage.tsx` |
| 4 | `CustomerDetailPage` summed orders in different currencies into one number | `computeCustomerStats` now returns `totalSpentByCurrency: Array<{currencyCode, amount}>`; UI renders one line per currency, never summed | `customerStats.ts`, `CustomerDetailPage.tsx` |
| 5 | WhatsApp number normalization could double-prefix a number that already had another country's prefix | Rewrote `normalizePhoneForWhatsApp`/`buildWhatsAppLink`: explicit `+` preserved, `00` international prefix recognized, customer's own `countryCode` preferred over the shop default, shop default used only as last resort; `OrderDetailPage` now looks up the order's customer and resolves their phone code | `whatsapp.ts`, `OrderDetailPage.tsx` |

A genuine **self-introduced regression was caught and fixed during this work**: a `useState(settings.currencyCode)` initializer only runs once, before the settings live-query resolves — without a `useEffect` re-sync, a brand-new product/expense could silently keep the fallback currency (XOF) instead of the seller's real one. Fixed in both `ProductFormPage.tsx` and `ExpenseFormPage.tsx`, caught by a test before being reported as done.

## PART 2 — Product costs and profit calculations

| # | Issue | Fix |
|---|---|---|
| 6 | A blank `purchaseCost`/`unitCost` silently became 0 | New `'nonNegativeRequired'` amount constraint: blank is rejected, explicit 0 remains valid. Applied to `ProductFormPage`'s purchase cost (label "Coût de revient par unité") and `ItemsEditor`'s manual line-item cost |
| 7 | Order-level `packagingCost` auto-filled from whichever catalog product was selected FIRST, ignoring quantity and every other line | Replaced with a deterministic sum: Σ (each item's catalog packaging cost × quantity), recomputed live from the full item list, for as long as the seller hasn't manually overridden the field. Historical orders are untouched (only applies while composing a NEW order) |
| 8 | `productProfitability`'s "profit" field allocated only **engaged** costs (zero before shipping), while `areaProfitability`/`sourceRevenue`/the dashboard used **full projected** costs for the identical order — the same order could show contradictory profit on different screens | Unified: `productProfitability` now allocates the same full `orderCosts()` basis as the sibling functions. Added explicit cross-screen consistency tests (`statistics.test.ts`, "issue 8") proving the same order yields the identical `profit`/`realizedMargin` total on product/city/source views |
| 9 | No overflow protection on price×quantity / cost×quantity; no upper bound on individual monetary fields | `ItemsEditor.addItem` now rejects a price×quantity or cost×quantity exceeding `Number.MAX_SAFE_INTEGER`; `nonNegativeMinorUnits`/`positiveMinorUnits` Zod schemas gained a `Number.MAX_SAFE_INTEGER` upper bound (a double at extreme magnitudes still satisfies `Number.isInteger()` while losing precision) |

## PART 3 — Order status and statistics

| # | Issue | Fix |
|---|---|---|
| 10 | `DeliveriesPage`'s "active" filter didn't exclude a declined confirmation | Reuses `isClosedForProjection`; declined orders get a red "Confirmation refusée" badge everywhere, and an inconsistency warning when declined + still actively processing |
| 11 | "Panier moyen" excluded only `cancelled`, not refused/returned/declined | Now uses `!isClosedForProjection(order)` — active pipeline + delivered orders only, with an explanatory caption on the stat card |
| 12 | Returned orders counted in the rate denominator but had no rate of their own | Added `returnedRate` to `computeRates`/`RateStats`, displayed on `StatsPage`; the five rates (delivered/refused/returned/cancelled/declined) now sum to 1 |
| 13 | Dashboard's "Ce qui reste (net)" implied real net profit without deducting goods/order costs; chart legend called a filtered, monetary projection "Commandes créées" | Relabeled to "Solde des encaissements après dépenses générales" with an explanatory caption; "Profit net estimé" card explains it excludes unallocated general overhead; chart legend renamed to "Ventes actives (hors refus/retours/annulations)". **No formula was changed — only labels/explanations**, per the explicit instruction |

## PART 4 — Reliable automatic backups

| # | Issue | Fix |
|---|---|---|
| 14 | Automatic backups were plaintext JSON | **Investigated before adding any dependency**: compared `@aparajita/capacitor-secure-storage` (chosen — MIT, ~175 GitHub stars, multi-year history, explicit Capacitor 8 support, Android-Keystore-backed AES-GCM) against `capacitor-secure-storage-plugin` (older RSA/PKCS1 Keystore pattern, legacy SDK16 branches) and a brand-new, unproven `@capnative` package (rejected: two-month-old repo, no adoption history — too risky for a commercial release's security feature). Implemented: `autoBackupKey.ts` gets-or-creates a 256-bit random key via that plugin (Android Keystore-backed on-device); `backupEncryption.ts` gained `encryptBackupTextWithKey`/`decryptBackupTextWithKey` (AES-256-GCM, no password/PBKDF2 needed — the key is already high-entropy); `autoBackup.ts` encrypts every new generation and transparently reads BOTH the new encrypted format and old plaintext generations (never rejects/deletes a pre-existing plaintext backup). **Verified genuinely encrypted** with a dedicated test asserting the raw on-disk bytes never contain the plaintext customer name/business name/amounts, plus a GCM-tamper-detection test and a cross-device-key-rejection test |
| 15 | Change-fingerprint ignored settings/counters/deliveryZonePricing/orderStatusHistory | `computeDataFingerprint` now covers every backed-up table |
| 16 | `exportBackup` read each table with a separate `toArray()` call — a concurrent write could produce a cross-table-inconsistent snapshot | Both `exportBackup` and `computeDataFingerprint` now read every table inside ONE Dexie `'r'` transaction |
| 17 | Restore only ever checked the single newest file | `findNewestValidAutoBackup()`: scans newest→oldest, validates each independently, uses the first genuinely valid one, never deletes a skipped/corrupted generation. `restoreFromLatestAutoBackup()` now returns which generation (timestamp) was actually used, shown to the user |
| 18 | — | Backup UI already showed enabled/disabled, last success date, destination, last error, "back up now", restore, and the phone-loss/theft disclaimer. Added: a low-storage warning (`navigator.storage.estimate()`, best-effort) |
| 19 | Manual export's "encrypt" checkbox defaulted OFF | Now defaults ON; unchecking it shows an explicit red warning about plaintext sensitive data before export |

**Honest limitation, explicitly flagged rather than glossed over**: this sandbox has no real Android device/emulator. The JS-side integration, the web fallback (exercised by all Vitest tests, genuinely round-tripping through `localStorage`), and the plugin's own published documentation/track record were all verified — but the actual Android-Keystore-backed behavior on a physical device could not be end-to-end verified here. This should be confirmed once on a real device before wide distribution.

## PART 5 — Cross-module audit

Focused spot-checks beyond the listed issues: product/order currency pinning on edit forms, WhatsApp phone-code data path (`CustomerFormPage` does let sellers set `countryCode`), free (seller-correctable) delivery/confirmation status transitions with an append-only `orderStatusHistory` audit trail (intentional existing design — manual corrections are expected in real small-business use, not a defect), double-submit guards on `TransactionPanel`, and `AndroidManifest.xml` (minimal permissions: only `INTERNET`; `allowBackup="false"` correctly set). **No new genuine defects found** beyond the 19 already fixed — no invented issues, per instruction.

## PART 6 — Regression tests

All 513 tests were **actually executed** (`npx vitest run`), not assumed. New/extended test files this round: `ItemsEditor.test.tsx`, `OrderFormPage.test.tsx`, `ExpenseFormPage.test.tsx`, `customerStats.test.ts`, `whatsapp.test.ts`, `statistics.test.ts`, `schemas.test.ts`, `DeliveriesPage.test.tsx` (new), `autoBackup.test.ts`, `BackupPage.test.tsx`, plus the v8 migration test. The 30 enumerated scenarios (financial, currency, statistics, backup) are covered across these files — e.g. explicit tests for: product/expense currency preservation on edit, cross-currency customer totals, WhatsApp `+`/`00`/customer-country-code resolution, packaging-cost determinism, price×quantity overflow rejection, product/area/source profit consistency for the same order, declined-confirmation exclusion from deliveries and averages, the returned rate, genuine automatic-backup encryption + tamper detection + multi-generation fallback, and default-on manual export encryption.

## PART 7 — Release

- `npx vitest run`: **513/513 passed**
- `npm run build` (`tsc -b && vite build`): **0 errors**
- `npx cap sync android`: 3 plugins synced (`@aparajita/capacitor-secure-storage`, `@capacitor/filesystem`, `@capacitor/share`)
- `./gradlew assembleRelease`: **BUILD SUCCESSFUL**
- APK signature: verified with `apksigner verify` — v2 scheme, signer cert SHA-256 matches the existing keystore exactly (**same signing key as all previous releases**)
- Package `com.commandesure.app`, versionCode **12**, versionName **1.2.0** (10 → 11 for the first build this round, → 12 after the second round of verified fixes below, per this project's own convention: +1 per release)
- `debuggable`: **false** (not overridden; `aapt dump badging` shows no `application-debuggable` flag)
- Archive integrity: `unzip -t` — no errors
- Inspected for stray artifacts: only `DebugProbesKt.bin` found (a standard, harmless Kotlin-coroutines resource bundled by the library itself in every build type — not application debug/test code); no `.map` files, no test fixtures, no literal secrets found in bundled JS/HTML
- Existing-data-survives-update: not literally re-verified by installing an old APK and upgrading on this sandbox (no device available); relies on Android's standard WebView-storage-persists-across-same-signature-update behavior plus this project's additive-only Dexie migrations (v1→v8, all backward compatible) — consistent with expectations but not device-tested this round

## Remaining limitations / not independently device-verified
- Android-Keystore encryption behavior for automatic backups (architecture and JS-side logic verified; real-device Keystore behavior not verified, no emulator/device available here)
- Post-update data survival on a real device (not literally tested this round)
- `npm audit`: 1 pre-existing high-severity advisory in `tar` (a transitive dependency of `@capacitor/cli`, a build-time-only tool never shipped in the APK) — not introduced by this round's changes, not a runtime/APK risk
