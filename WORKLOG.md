# WORKLOG — COMMANDE SÛRE

> Permanent project workbook. Read this file and inspect the actual codebase before continuing development in any new session. Do not rely on conversation history alone.

---

## A. Project Overview

**Objective:** A professional, lightweight, mobile-first, offline-first business management app for independent online sellers (WhatsApp, Instagram, Facebook, TikTok) in African markets (and eventually international). Helps sellers manage orders, customers, deliveries, failed deliveries/returns, and — critically — their *real* profitability (not just revenue).

**Target users:** Solo or small-team social-commerce sellers with low/mid-end Android phones, intermittent internet access, operating in multiple currencies and with informal/variable delivery arrangements (personal couriers, delivery companies, cash-on-delivery).

**Main features (MVP):**
- Dashboard (orders, revenue, real vs. estimated profit, delivery losses)
- Order management (multi-product, multi-source, multi-payment-method)
- WhatsApp confirmation (deep links + message templates, manual status — no automation/scraping)
- Customer management (history, factual indicators, no auto-fraud-labeling)
- Delivery workflow (configurable statuses, separate from payment status)
- Profitability engine (gross/net/realized profit, integer-based money math)
- Product catalog (simple, no full inventory system in MVP)
- Statistics (delivery/refusal/cancellation rates, best/worst products & zones)
- Backup/security (PIN, JSON backup/restore, CSV export, PDF reports)

**Technical architecture:** Offline-first Progressive Web App — React + TypeScript + Vite + Tailwind CSS + Dexie.js (IndexedDB) + Service Worker (vite-plugin-pwa). No mandatory backend, no account required. Android distribution via Capacitor (WebView wrapper around the same codebase — documented as such, not marketed as "fully native").

**Connected cloud services:** The user has Supabase and Vercel connected but currently *disabled*. They are **not required** for the MVP (fully local-first). They could be enabled later, in a future phase, only if the user wants optional cloud backup/multi-device sync — to be decided, not assumed.

---

## B. Open-Source Research

Research performed via web search (GitHub listings + READMEs). No repository was cloned/executed in this phase — license and architecture review only, based on published README/metadata.

### Comparison table

| Project | Stack | License | Relevant for | Verdict |
|---|---|---|---|---|
| **small-pos-open-source** (longnick) | React 19, TS, Vite, Tailwind, Zustand, Dexie/IndexedDB | MIT | Offline-first architecture pattern nearly identical to our target: integer-money core, PIN hashed with Web Crypto (not stored in plaintext), JSON backup/restore, multi-tab concurrency handling, Playwright E2E tests | **Reference only.** Validates our stack choice (React+Vite+Tailwind+Zustand+Dexie). Restaurant/table domain is irrelevant; do not copy business logic, but the Dexie schema/migration docs and PIN-hashing approach are worth studying as patterns. |
| **salescloserpro.ai** (harborglowvintage-oss) | React, Vite, Tailwind, Zustand, Electron | Apache-2.0 (name/logo reserved) | CRM (clients, notes), quote/PO builder, PDF export (branded), JSON backup via File System Access API, dark/light theme | **Reference only.** Apache-2.0 is commercially permissive, but the app targets desktop/Electron quoting workflows, not mobile order/delivery tracking. Useful as a pattern reference for PDF export and backup UX, not for direct code reuse. |
| **OpenPOS** (yoalmog) | Kotlin/Jetpack Compose native Android + Vercel serverless backend | MIT | Native Android POS with cloud backoffice | **Rejected.** Wrong stack entirely (native Kotlin, not web/PWA) and introduces a mandatory cloud backend we don't want. |
| **openpos** (omar16100) | Rust core + WASM + Svelte | AGPL-3.0-only | Offline-first POS core, integer money, PIN auth | **Rejected for code reuse.** AGPL-3.0 requires derivative works (including network-accessible ones) to be released under AGPL — incompatible with selling COMMANDE SÛRE as a closed commercial product. Architecture ideas (integer money, local journal) are already industry-standard and don't require copying AGPL code. |
| **OpenPOS** (TharinduKetipe) | Java + MySQL | GPL-2.0 | Classic desktop POS | **Rejected.** Obsolete stack (desktop Java/MySQL) and GPL-2.0 copyleft is incompatible with a closed-source commercial product. |
| **Posnic** | — | AGPL-3.0 | Offline-first retail/restaurant POS | **Rejected.** Same AGPL copyleft issue as above. |
| **Odoo POS** | Python/JS, PostgreSQL | LGPL-3.0 | Full ERP incl. offline POS | **Rejected for MVP.** Massively disproportionate (full ERP suite) for a lightweight mobile-first app; LGPL is more permissive than GPL/AGPL but pulling in Odoo's architecture would be absurd overkill here. |
| **ERPNext / Frappe POS** | Python, MariaDB | GPL-3.0 | ERP with POS module | **Rejected.** Same reasons as Odoo (too heavy) plus GPL-3.0 copyleft. |
| **park-manager** (atul0016) | React, Dexie, Appwrite | Not specified in README | Multi-tenant Dexie sync pattern, RBAC | **Reference only** (no explicit license found — per our rule, code without an explicit license must never be assumed reusable). The sync pattern (`synced` flag + periodic push) is a standard, well-known pattern, not unique IP — safe to apply the *idea*, not the code. |

### Conclusion of the research

No existing open-source **application** is a close enough functional match (order + delivery + profitability for social-commerce sellers) to justify forking. Several *mature, independently-licensed libraries* are, however, the clear industry-standard building blocks for exactly this kind of offline-first PWA, and are what every reference project above independently converged on:

| Library | Purpose | License |
|---|---|---|
| React + TypeScript + Vite | App framework & build tooling | MIT |
| Tailwind CSS | Styling | MIT |
| Dexie.js | IndexedDB wrapper (local database) | Apache-2.0 |
| Zustand | Lightweight UI state management | MIT |
| vite-plugin-pwa / Workbox | Service worker, manifest, offline shell | MIT |
| React Router | Navigation | MIT |
| Recharts | Dashboard charts | MIT |
| jsPDF + jspdf-autotable | PDF report generation | MIT |
| PapaParse | CSV import/export | MIT |
| Capacitor (Ionic) | Android packaging (WebView wrapper) | MIT |
| Web Crypto API (native browser API) | PIN hashing | N/A (browser standard, no dependency) |

**Money/financial calculations:** No external library needed. Decision: store and compute all monetary values as **integers in the currency's smallest unit** (e.g., cents, or whole units for currencies without subdivisions like XOF/XAF which have no minor unit in everyday use). This avoids floating-point rounding errors entirely without adding a dependency (rejecting decimal.js/dinero.js as unnecessary weight for this use case). Formatting for display uses `Intl.NumberFormat` with the seller's configured currency.

**Why no app was forked:** All MIT/Apache-licensed candidates are either the wrong domain (restaurant POS, desktop quoting) or wrong platform (native Android + cloud backend). All close *architectural* matches to "offline-first, integer-money, PIN-protected, Dexie-based" are AGPL/GPL, which would force open-sourcing COMMANDE SÛRE if we copied their code — unacceptable for a product meant to be sold commercially. The correct, lowest-risk strategy is to build the domain logic (orders, deliveries, profitability) ourselves on top of mature, permissively-licensed libraries, applying well-known architectural *patterns* (not copied code) validated by this research.

---

## C. Architecture Decisions

### User decisions (Session 1)
1. **Currency:** single configurable currency per install (set once in Settings, e.g. XOF, XAF, MAD, GNF, EUR...). No multi-currency per order in MVP.
2. **Market defaults:** generic West/Central Africa — no single country hardcoded; delivery zones (city/neighborhood), payment methods, and order sources are all user-configurable lists with sensible generic defaults (Cash on Delivery, Mobile Money, Bank Transfer, Cash).
3. **Android:** deferred to Phase 6 as originally planned. PWA is the sole focus through Phases 3–5.
4. **PIN:** simple 4-digit PIN for MVP (no lockout counter yet — documented as a known limitation, lockout can be added later without schema changes).

### Frontend
- React 18 + TypeScript + Vite, Tailwind CSS, React Router (navigation), Zustand (small global UI state only — selected period filters, theme, auth/unlock state). Business data is read directly from Dexie via `dexie-react-hooks` `useLiveQuery` — no data duplicated into Zustand.
- Component structure: `src/domain` (pure business logic, framework-agnostic, fully unit-tested) / `src/db` (Dexie schema + repositories) / `src/features/<module>` (UI per functional module) / `src/components` (shared UI primitives).

### Database (Dexie / IndexedDB) — schema v1

```
settings      : id (=1 singleton), businessName, currencyCode, pinHash, pinSalt,
                orderSources[], paymentMethods[], deliveryCouriers[], theme, createdAt, updatedAt
customers     : id, name, phone, city, neighborhood, address, notes, createdAt, updatedAt
                (indexes: name, phone)
products      : id, name, description, imageDataUrl, purchaseCost, sellingPrice,
                category, quantity, variations[], archived, createdAt, updatedAt
                (indexes: name, category, archived)
orders        : id, orderNumber (sequential), customerId, customerSnapshot{name,phone,city,neighborhood,address},
                items[]{productId?, name, unitSellingPrice, unitCost, quantity},
                source, confirmationStatus, deliveryStatus, paymentStatus,
                amountCollected, deliveryCost, additionalDeliveryCosts, packagingCost,
                advertisingAllocation, additionalExpenses, courier,
                dispatchDate, deliveryDate, returnDate, refusalReason, notes,
                createdAt, updatedAt
                (indexes: orderNumber, customerId, deliveryStatus, paymentStatus, source, createdAt)
```

All monetary fields are **integers in the smallest unit of the configured currency** (e.g. centimes, or whole units for currencies with no practical subdivision — the app never stores or computes with floats for money).

Order lifecycle uses **three independent status fields** per the brief's explicit requirement (delivery ≠ payment):
- `confirmationStatus`: `pending | confirmed | declined` (manual, set after WhatsApp confirmation)
- `deliveryStatus`: `new | awaiting_confirmation | confirmed | preparing | shipped | in_transit | delivered | refused | returned | cancelled`
- `paymentStatus`: `unpaid | partial | paid` (derived from `amountCollected` vs. order total, but stored for fast querying)

Customer-level stats (order count, delivered count, refused count, total spent) are **computed on read** via Dexie queries, not denormalized — avoids stale data, and dataset sizes for a single seller are small enough (thousands of orders) that this stays fast.

### Financial formulas (Module F) — to be implemented in `src/domain/profitability.ts`, fully unit-tested

For one order, let `itemsTotal = Σ(unitSellingPrice × quantity)` and `costOfGoods = Σ(unitCost × quantity)`:

- **Order total (selling price)** = `itemsTotal`
- **Order costs** = `packagingCost + deliveryCost + additionalDeliveryCosts + advertisingAllocation + additionalExpenses`
- **Gross profit** = `itemsTotal − costOfGoods` (ignores costs/collection — product margin only)
- **Estimated net profit** = `itemsTotal − costOfGoods − orderCosts` (assumes full payment collected — a projection, never shown as "cash in hand")
- **Realized profit** = `amountCollected − costOfGoods − orderCosts` (actual cash-based result; this is the number sellers should trust)
- **Outstanding amount** = `itemsTotal − amountCollected` (only meaningful while paymentStatus ≠ paid)
- **Delivery loss** (for `deliveryStatus` = `refused` or `returned`) = `costOfGoods + orderCosts − amountCollected` (money spent that produced no net revenue; amountCollected is usually 0 here but may be partial)
- **Profit margin** = `Estimated net profit / itemsTotal` (percentage)

Dashboard-level aggregates sum these per-order figures over a date range/filter. The UI must never label "Estimated net profit" and "Realized profit" with ambiguous wording — labels will explicitly say "estimé" vs "réellement encaissé".

### Offline strategy
Everything reads/writes local IndexedDB directly — no sync queue needed since there is no backend in the MVP. Service worker (vite-plugin-pwa, Workbox) precaches the app shell so the app opens and fully functions with zero network. Cloud sync (Supabase) is an explicit non-goal for the MVP; it stays disabled per user's current app settings and can be revisited as a later optional phase.

### PWA
Web App Manifest, installable, custom icons (multiple sizes), offline shell, update-available prompt (new service worker version detected → user-triggered reload).

### Android (Phase 6)
Capacitor wrapping the same web build — a WebView-based shell with native filesystem access for backup/export, not a from-scratch native rewrite. This is documented explicitly so it's never confused with "fully native" performance characteristics.

**Toolchain used to build the APK in this sandbox (ephemeral — does not survive a sandbox reset, must be reinstalled):**
- OpenJDK 21 (Eclipse Temurin, downloaded directly — Debian bookworm's apt repo only ships JDK 17, but Capacitor's Android Gradle module requires Java 21 source compatibility).
- Android command-line tools + `platform-tools` + `platforms;android-34` + `build-tools;34.0.0`, installed via `sdkmanager`.
- Reproducible via `scripts/setup-android-sdk.sh` (installs the toolchain) and `scripts/build-android.sh` (full build: `npm run build` → `npx cap sync android` → `./gradlew assembleDebug`).

**appId:** `com.commandesure.app`. **appName:** "Commande Sûre". Adaptive launcher icon background set to the brand navy (`#0F172A`) to match the PWA icon.

**Known limitation:** only a **debug** APK has been produced so far (auto-signed with Gradle's debug keystore — installable by sideloading, not distributable via Play Store). A release build needs a real signing keystore (keytool-generated, kept secret, never committed) and `assembleRelease` — not done yet, flagged as a next step, not silently skipped.

### Security
Local 4-digit PIN (hashed with Web Crypto `SubtleCrypto.digest`, salted, never stored in plaintext) gating app access. Known MVP limitation, to be stated explicitly in-app: no lockout after failed attempts yet, and the PIN protects against casual access on a shared device only — it does **not** protect against data loss if the device is lost/broken, which is why JSON backup/export is presented as the user's own responsibility, not an automatic safeguard.

---

## D. Development Progress

- [x] Dashboard — implemented (stat cards, date-range filter, estimated vs. realized profit, delivery losses, daily revenue/collected chart). Not yet manually clicked through in a browser by a human.
- [x] Order management — implemented (create/edit/delete, multi-product, multi-source, search/filter by status). Not yet manually tested end-to-end.
- [x] Customer management — implemented (CRUD, order history, computed stats). Not yet manually tested end-to-end.
- [x] WhatsApp integration — implemented (message template + wa.me deep link + manual confirmation status). No automation, as required. Not yet manually tested end-to-end.
- [x] Delivery management — implemented (configurable status list, courier/dates/costs fields, separate from payment status). Not yet manually tested end-to-end.
- [x] Profitability engine — implemented AND unit-tested (18 tests across money.ts/profitability.ts). This is the one module validated by automated tests beyond "it compiles".
- [x] Product catalog — implemented (CRUD, image upload, quick-add to orders). Not yet manually tested end-to-end.
- [x] Statistics — implemented (rates, product/area/source profitability ranking, average return cost) and unit-tested. Not yet manually tested end-to-end.
- [x] Backup and restoration — implemented (JSON export/import with validation, CSV export, PDF report). Not yet manually tested end-to-end (especially the restore path with a real exported file).
- [x] PWA installation — manifest, icons (192/512/512-maskable/apple-touch/favicon), service worker via vite-plugin-pwa configured. Installability not yet verified on a real device.
- [x] Android APK — Phase 6 started ahead of schedule at the user's request (the live web preview proved unreliable in this session — see Session History). Capacitor added (`@capacitor/core`, `@capacitor/android`), native `android/` Gradle project generated, debug APK successfully built and downloadable (`build-output/commande-sure-debug.apk`, ~5.2MB). Custom launcher icons installed at all densities. Release (signed, Play Store–ready) build NOT done yet — debug APK only, installable via "unknown sources" sideloading. See Section C for the toolchain decisions.
- [ ] Testing and optimization — unit tests pass (35/35) and `tsc --noEmit` is clean; production build succeeds with route-level code-splitting (initial JS ~118KB gzip). Manual UI testing on a real/simulated small Android screen has NOT been performed yet — this agent has no browser screenshot tool in this session, only the dev server's HTTP/logs. The user should click through the live preview and report any issues.

---

## E. Current Development State

**Completed:**
- Phase 1 — open-source research, license audit, stack recommendation.
- Phase 2 — architecture decisions (currency, market defaults, Android timing, PIN depth), Dexie schema, financial formulas documented.
- Phase 3 — project foundation: Vite + React 18 + TypeScript + Tailwind v4 (CSS-based dark mode via `.dark` class + `@custom-variant`), Dexie v4 schema with atomic order-number counter, Vitest configured, vite-plugin-pwa configured with manifest + generated icons (192/512/512-maskable/apple-touch/favicon via ImageMagick resize of a generated source image).
- Phase 4/5 (combined, built as vertical slices) — all MVP functional modules implemented: Dashboard, Orders (list/detail/create/edit with items editor + customer picker), Customers (list/detail/create/edit), WhatsApp confirmation (message template + wa.me deep link, manual status only), Deliveries (status-grouped list), Profitability engine (fully unit-tested), Product catalog, Statistics, Settings (currency/sources/payment methods/couriers/theme), Backup page (JSON export+import with validation, CSV export, PDF report — jsPDF/jspdf-autotable/papaparse all dynamically imported so they never load until the user actually exports).
- PIN gate: setup flow (create+confirm), entry flow, Web Crypto SHA-256 hashing with random salt, numeric keypad UI. No lockout counter yet (documented limitation, matches MVP decision).
- Performance pass: route-level code-splitting (`React.lazy`) for every page, dynamic imports for jsPDF/autotable/papaparse, and recharts was removed entirely in favor of a small dependency-free `SimpleBarChart` component after measuring that recharts alone added ~150-200KB gzip to the initial bundle — not acceptable for the stated low-end-Android target. Initial JS payload on the Dashboard route is now ~118KB gzip (shared vendor chunk: React + Router + Dexie + Zustand) + ~2KB for the page itself.
- 35 automated unit tests across 7 files (money, pin, profitability, paymentStatus, whatsapp helpers, statistics, backup validation), all passing. `tsc --noEmit` clean. Production build succeeds.

**In progress:** None — paused for user review/testing before continuing.

**Remaining:**
- Manual UI testing in an actual browser (this agent has no screenshot/browser-automation tool in this session; only verified via unit tests, `tsc`, production build, and raw HTTP checks against the dev server). The user should click through the live preview.
- Phase 6 (Android/Capacitor) — not started, deferred per user decision.
- Phase 7 (formal QA pass: offline testing, responsive testing on real devices, security review) — not started.
- Possible refinements once real usage surfaces them: order editing after partial payments, multi-item quantity edit UX polish, customer merge/dedupe tooling.

**Known bugs:** None identified yet — but see "Remaining" above: the UI has not been manually exercised, so UI-level bugs (as opposed to compile/type/unit-test issues) may still exist and haven't been looked for.

**Failed approaches:**
- Tailwind v4's default PostCSS setup was replaced with `@tailwindcss/vite` (the officially recommended integration for Vite projects in v4) after scaffolding defaulted to the older `postcss`/`autoprefixer` packages.
- Initial dashboard chart implementation used `recharts`; removed after measuring its bundle-size impact against the brief's explicit low-end-Android performance requirement (see Performance pass above).

**Pending decisions:** None blocking further work; all Phase 2 questions were answered by the user (see Section C).

**Next development action:** Wait for the user to try the live preview (PIN setup, creating a product, creating an order end-to-end, checking the dashboard numbers, trying JSON backup/restore) and report back issues or requested changes before proceeding to Phase 6/7.

---

## F. Testing Records

**Automated tests (Vitest), Session 1:**
| File | What it covers | Result |
|---|---|---|
| `src/domain/money.test.ts` | Integer minor-unit parsing/formatting, no float drift over 10k additions | 7/7 pass |
| `src/domain/profitability.test.ts` | Gross/net/realized profit, outstanding, delivery loss, margin, multi-order summary | 11/11 pass |
| `src/domain/paymentStatus.test.ts` | unpaid/partial/paid derivation incl. overpayment | 4/4 pass |
| `src/domain/pin.test.ts` | PIN hash/verify round-trip, salt uniqueness, format validation | 4/4 pass |
| `src/domain/whatsapp.test.ts` | Phone normalization, wa.me link encoding | 2/2 pass |
| `src/domain/statistics.test.ts` | Delivery/refusal/cancellation rates, product profitability ranking, average return cost | 5/5 pass |
| `src/domain/backup.test.ts` | Backup file shape validation (rejects malformed/untrusted import data) | 2/2 pass |

Total: 35/35 passing. `npx tsc --noEmit` clean. `npm run build` succeeds (see Section E for bundle sizes).

**Not yet tested:** Any actual UI interaction (clicking buttons, filling forms, navigating between pages) — this agent had no browser/screenshot tool available this session. The dev server was confirmed to serve HTTP 200 with no server-side errors in its logs, which rules out build-breaking mistakes but does NOT confirm the UI behaves correctly. Devices/browsers tested: none (local dev server only, via curl).

---

## G. Session History

### Session 2 — 2026-12-03
- The live web preview (PWA dev server) proved unresolvable within this session: the sandbox hosting it was observed to reset between essentially every user turn (`node_modules` and all background processes gone each time, confirmed repeatedly), even across different ports and a from-scratch dependency reinstall. Diagnosed via an automated full-render smoke test (added `src/App.test.tsx` using `fake-indexeddb` + Testing Library to simulate a real browser's first launch) which passed, proving the application code itself was never the cause — the issue was the session's preview infrastructure. Documented this clearly to the user rather than guessing.
- At the user's explicit request, pivoted to Phase 6 (Android APK) ahead of the original roadmap, since an installable APK sidesteps the unreliable live-preview entirely.
- Installed the Android build toolchain from scratch in the sandbox: OpenJDK 21 (Temurin — apt only has JDK 17, which is insufficient for Capacitor's Android Gradle module), Android command-line tools, platform 34, build-tools 34.0.0. Captured the exact steps in `scripts/setup-android-sdk.sh` since this toolchain will very likely need reinstalling again next session (same ephemeral-sandbox behavior affects anything outside the tracked workspace files).
- Added Capacitor (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`), ran `cap init` (appId `com.commandesure.app`) and `cap add android`, generated proper launcher icons at all densities from the existing PWA icon source, set the adaptive icon background to the brand navy.
- Built and verified (via `aapt dump badging`) a working debug APK: `build-output/commande-sure-debug.apk` (~5.2MB, package/icon/launch activity all correct). This is a debug build (Gradle's auto debug keystore) — installable by sideloading, not yet a Play Store–ready signed release.
- Added `scripts/build-android.sh` for a repeatable one-command rebuild (`npm run build` → `cap sync android` → `gradlew assembleDebug`).
- Began the "premium UI" pass requested in the same message, built on mature open-source primitives rather than custom-coded equivalents:
  - Added `@radix-ui/react-dialog` + `@radix-ui/react-toast` (Radix UI — same accessible, unstyled-primitive foundation used by shadcn/ui and most modern design systems). Replaced every native `window.confirm()`/`window.alert()` call (6 call sites across orders/customers/products/backup) with a styled `ConfirmDialog` (promise-based `useConfirmDialog()` hook) and a toast system (`toast()` helper + `<Toaster />`) — native browser popups look especially jarring inside an Android WebView and were flagged as a concrete "not premium" issue worth fixing first.
  - Replaced the hand-drawn SVG icon set with `lucide-react` (MIT, ~1500 crisp consistent icons, tree-shakeable) across navigation, headers, and action buttons.
  - Introduced `class-variance-authority` + `clsx` + `tailwind-merge` (the standard shadcn/ui-style variant pattern) to make `Button`/`Badge` variants type-safe and composable instead of hand-rolled template-literal class strings.
  - Redesigned the Dashboard hero section (dark gradient "realized profit" card, icon-labeled stat cards, refined chart color accents using the emerald brand accent) — the highest-visibility screen in the app.
  - Refined the bottom navigation (emerald active-state accent + top indicator bar instead of plain color change) and `PageHeader` typography.
  - Cost check: the shared vendor JS chunk grew from ~118.5KB to ~132KB gzip after adding Radix UI + lucide-react + cva — rebuilt and reverified the production build still succeeds; still well within a reasonable budget for the stated low-end-Android target.
  - Rebuilt and reverified the Android debug APK after these changes (`npx cap sync android` + `gradlew assembleDebug`) — build succeeded, same `build-output/commande-sure-debug.apk` path.
- **Not done yet:** a release/signed APK (needs a keystore — a deliberate next step, not silently skipped); further UI passes (Radix Select evaluated and deliberately NOT adopted — native `<select>` already renders as the OS-native picker on Android/mobile, which is arguably better UX than a custom dropdown, so it was kept as-is rather than "fixing" something that wasn't broken); deeper per-screen visual polish beyond the Dashboard (Orders/Customers/Catalog list screens still use the pre-existing, simpler card styling).
- Continued the visual pass per explicit feedback: "should look like African apps, but premium, pleasant, fast, and accessible to everyone." Concretely:
  - Added a "quick actions" shortcut grid (`QuickActions.tsx`) on the Dashboard — one-tap colored icon tiles for the 4 most common tasks (new order, new customer, catalog, stats). This is the "service grid" pattern used by mobile-money apps (Wave, OPay, M-Pesa) specifically because it's fast and easy to scan regardless of reading ability.
  - Added a floating action button (`Fab.tsx`) on the Dashboard for one-tap "new order" access from the home screen.
  - Converted the Orders and Deliveries status filters from `<select>` dropdowns to horizontal tappable filter chips — fewer taps, more visually scannable, consistent interaction pattern across the app (reduces cognitive load, a concrete accessibility improvement for "everyone" regardless of literacy/tech comfort).
  - Added colored initial avatars (`Avatar.tsx`, deterministic color per name) for customers, in both the list and detail screens — faster visual recognition than a wall of text.
  - Added icons to the "More" menu entries for faster scanning.
  - Warmed the light-mode background from cold slate to `stone-50` for a friendlier, less "corporate SaaS" feel while keeping dark mode as-is for contrast.
  - Rebuilt and reverified (tsc clean, 36/36 tests pass, production build succeeds) and rebuilt the Android debug APK after these changes.
- **Deliberately not changed:** color palette stays emerald-primary (already the dominant color in most African fintech apps — M-Pesa, OPay, Chipper Cash — so it already fit the brief; no reason to replace a correct choice). Native `<select>` kept for all remaining dropdowns that aren't primary filters (see earlier rationale).
- **Next steps:** continue the UI premium pass on remaining screens (Catalog, Order form) if the user wants more of this treatment; produce a signed release build once the user wants to actually distribute the app (vs. just testing it).

### Session 3 — 2026-12-03 (continued)
User feedback: add a clearer light/dark toggle, fix JSON export (not reliably usable from the installed APK), curate currencies for West Africa and show "FCFA" instead of "XOF", and do a bug pass.

- **Theme toggle:** replaced the Settings page's theme `<select>` with a 3-button segmented control (Clair/Sombre/Auto with icons), moved to the top of Settings for visibility. The underlying logic (`ThemeEffect.tsx`, `.dark` class toggling) was already correct — this was a discoverability/UI issue, not a functional bug.
- **Currencies:** curated the list to lead with West Africa (XOF, GHS, NGN, GMD, SLE, LRD, GNF, CVE, MRU) plus XAF/USD/EUR as secondary options, removed North Africa entries (MAD, DZD, TND) that were unlikely to be relevant. Added a display override so XOF and XAF render as "FCFA" (what sellers actually call it) instead of Intl's raw ISO-code/CLDR output — covered by a new unit test.
- **Real bug found and fixed — JSON/CSV/PDF export didn't reliably reach device storage from the installed APK:** the export buttons used a browser `<a download>` + blob URL trick, which browsers handle via their download manager but a Capacitor Android WebView does not reproduce the same way, so "download" could silently do nothing or be impossible to find on the device. Fixed by adding `@capacitor/filesystem` + `@capacitor/share`: exports are now written to the app's cache directory and handed to Android's native share sheet (`src/lib/fileExport.ts`), so the user explicitly picks where the file actually goes (Fichiers, Drive, WhatsApp, email...). The web/PWA build keeps the original blob-download path, since that works correctly in a real browser. The backup/restore *feature itself* was kept (it's a mandated safety requirement per the brief, Module I) — only the broken delivery mechanism was replaced, not the feature.
- **Real bug found and fixed — Capacitor package version mismatch broke native Android builds:** `@capacitor/cli` had resolved to `8.6.3` while `@capacitor/core`/`@capacitor/android` were `9.0.0`, discovered only once `@capacitor/filesystem`/`@capacitor/share` were added (their v9 Kotlin-based Gradle modules require a Kotlin-aware root project template that the mismatched v8-era project didn't have — build failed with `Could not find method kotlin()`). Investigated further: Capacitor 9 requires Node ≥24, but this sandbox has Node 22, so CLI 9 cannot actually run here (`npx cap --version` hard-fails on the Node engine check). Resolution: pinned the entire Capacitor toolchain to the last consistent 8.x line (`core`/`android`/`cli` 8.6.3, `filesystem` 8.1.6, `share` 8.0.3) — all mutually compatible and compatible with Node 22. Regenerated the `android/` project from scratch with this consistent set (old project removed, re-added, custom icons/branding/SDK path reapplied) and rebuilt successfully.
- Rebuilt and reverified everything after all of the above: `tsc --noEmit` clean, 37/37 unit tests pass (added one for the FCFA display override), production web build succeeds, Android debug APK builds successfully with the native filesystem/share plugins linked (verified via `aapt dump badging`).
- **Note for future sessions:** if `npm install` ever pulls a newer `@capacitor/cli` (9.x) again, it will fail outright on this sandbox's Node 22 — pin Capacitor packages to the 8.x line explicitly (or upgrade Node to ≥24 first) rather than letting npm pick "latest".

### Session 4 — 2026-12-03 (continued)
User feedback: an error screen asking to refresh appears on the very first app open after installing (never again after that), light-mode colors look inconsistent/"doesn't look like anything", asked for a careful visual pass and an audit of UI elements for genuine usefulness, and confirmed some "XOF" was still visible somewhere.

- **Real bug found and fixed — first-launch error screen:** the PWA service worker (vite-plugin-pwa) was being auto-registered unconditionally, including inside the installed Capacitor Android app. A service worker has no purpose there — the app shell is already bundled natively, there's no network round-trip to cache — and registering one on first cold start was the most plausible cause of the one-time error (matching our own `ErrorBoundary`'s "Une erreur est survenue" / "Recharger la page" message, which is what the user described). Fixed by setting `injectRegister: false` in the Vite PWA config and adding `src/pwa.ts`, which only registers the service worker when `Capacitor.isNativePlatform()` is false (i.e. only in the real browser/PWA build). **Honest caveat:** this is the most plausible root cause and the architecturally correct fix regardless (a native-wrapped app should never run a redundant service worker), but it could not be 100% confirmed against a real device in this sandbox (no Android device/emulator available here) — if the error recurs after this fix, it needs a different root cause investigation.
- **Remaining "XOF" found and fixed:** eight form field labels (order/product cost, price, delivery fee, packaging, advertising, amount collected, etc.) were interpolating `settings.currencyCode` directly, bypassing the FCFA display override added last session. Added `currencyDisplayLabel()` to `money.ts` and used it everywhere a currency code appears in UI text; added a regression test.
- **Light-mode visual pass:** diagnosed the "doesn't look like anything" complaint as a genuine design mistake — the warm `stone-50` page background (added in the previous "African apps" pass) clashed with the cooler slate-based cards/text and especially with the multi-color pastel tiles (emerald/blue/amber/purple) used for quick actions and the "More" menu, producing a muddy, uncoordinated look rather than a premium one. Fixed by: reverting the page background to the cooler, cleaner `slate-50`; unifying the quick-actions grid to a single accent (emerald for the primary "new order" tile, neutral slate for the other three) instead of one-color-per-tile; unifying the "More" menu icons to the same neutral slate treatment. Buttons and other already-working components were deliberately left untouched per the user's explicit request. Also gave the dashboard's bar chart real polish (rounded bar tops, a baseline, and a tap-to-reveal value tooltip) since it was previously bare, functional-but-plain divs.
- **Code usefulness audit:** reviewed the codebase for dead/decorative-only code. The strict TypeScript config (`noUnusedLocals`/`noUnusedParameters`, already enabled since Phase 3) means there was no literal unused code to find — it would fail `tsc` otherwise. Asked the user to point to a specific element they consider not useful, since "take the useful things further or remove them" was stated generally; proactively simplified the visual noise sources identified above rather than guessing at deeper feature removal.
- Rebuilt and reverified: `tsc --noEmit` clean, 37/37 tests pass, production build succeeds, Android debug APK rebuilt successfully.

### Session 6 — 2026-12-04
User gave a large, structured mission brief: full audit, then rebuild the financial engine (transaction history, refunds, delivery-fee-charged vs delivery-cost, per-order currency), fix statistics, improve stock/customers/backup/security/WhatsApp/PWA/Android, write mandated test scenarios, and produce AUDIT.md/ARCHITECTURE.md/FINANCIAL_RULES.md/TEST_REPORT.md/CHANGELOG.md — explicitly phase by phase, verifying after each phase.

- **Phase 1 (this entry): full code-verified audit.** Read through the domain layer, repositories, UI, Android manifest, and PWA config; confirmed or refuted every point in the user's brief against the actual code (not assumptions), and found several additional confirmed bugs through direct inspection. Wrote `AUDIT.md` with severity ratings, exact file references, and recommendations. Key **confirmed, critical** findings:
  - Changing the currency in Settings silently corrupts the displayed value of old orders (raw stored integers get reinterpreted under the new currency's decimal convention — not just "not converted", actively wrong).
  - No transaction history — `amountCollected` is a single mutable number, refunds can't be represented.
  - No distinction between `deliveryFeeCharged` (billed to customer) and `deliveryCost` (paid to courier) — the order total silently ignores delivery fees charged to the customer.
  - JSON backup doesn't include the `counters` table — restoring resets order numbering, risking duplicate order numbers.
  - "Zones les plus rentables" (Stats page) is sorted by revenue, not profit — a real, concrete bug (mislabeled metric).
  - `deliveryLoss()` always assumes 100% of the product cost is lost on refusal/return, with no modeling of a recovered/resellable product.
  - Delivery/refusal/cancellation rates are computed over *all* orders including still-pending ones, diluting the rates.
  - The dashboard's status counters don't cover `shipped`/`in_transit`/`cancelled` — the total doesn't equal the sum of displayed categories.
  - `lock()` in the auth store is never called anywhere — no automatic re-lock when the app is backgrounded.
  - WhatsApp phone numbers aren't validated/normalized with a country code — a local-format number produces a broken `wa.me` link.
  - Product `quantity` is purely declarative, never adjusted by order creation/cancellation/return — not a real stock system.
  - Customer deletion is a hard delete, leaving orphaned `customerId` references and a blank customer-detail page.
  - Only a debug APK has ever been built — no signed release build exists yet.
  - See `AUDIT.md` for the full list (21 confirmed findings across 🔴🟠🟡⚪ severities), what was checked but *not* confirmed (no unjustified `any` usage found, no simulated/fake functionality found), and the priority order recommended.
- **Phases 2-4 completed in the same session (financial engine rebuild):**
  - New Dexie schema v2 with a real migration (`src/db/schema.ts`): `Transaction[]` replaces `amountCollected`, `currencyCode` snapshotted per order, `deliveryFeeCharged` separated from `deliveryCost`, `returnRecovery` added, `Customer.archived` added. Migration verified with a dedicated test (`src/db/migration.test.ts`) that seeds a genuine v1-shaped database and confirms every existing order survives with correct converted values — not just code review, an actual executed test.
  - Rewrote `src/domain/profitability.ts`, `transactions.ts` (new), `paymentStatus.ts`, `statistics.ts`, `dashboardSeries.ts`, `customerStats.ts` around the new model. Fixed, with tests: the area-profitability sort bug (A5), the all-or-nothing delivery loss formula (A6), the diluted success/failure rates (A7), the dashboard status-count gap (A8).
  - Added `splitByCurrency()` so dashboard/statistics aggregates never mix orders created under different currencies, with a visible note when some are excluded — fixes the critical currency-change corruption bug (A1).
  - Rewrote `OrderFormPage`, `OrderDetailPage` (new `TransactionPanel.tsx` for the payment/refund ledger UI), `OrdersListPage`, `DeliveriesPage`, `DashboardPage`, `StatsPage`, `BackupPage` to use the new engine exclusively — no screen recomputes financial numbers itself.
  - Backup/restore (`src/db/backupRepo.ts`, extracted out of the page component for testability): now includes `counters` (A4), validates each order's inner shape not just top-level arrays (A16), and automatically downloads a safety backup of current data before any restore (A15). Verified with a real Dexie round-trip test (Scenario F).
  - Customer deletion replaced with archiving (`archiveCustomer`/`unarchiveCustomer`) to stop orphaning order references (A12); `CustomerDetailPage` now shows a friendly message instead of a blank page for a genuinely missing customer.
  - WhatsApp: added a configurable default country code (`Settings.whatsappCountryCode`), phone normalization now prepends it when missing, and a visible warning appears when a number still looks implausible after normalization (A10).
  - Security: the app now re-locks automatically when backgrounded (`visibilitychange`, no new dependency) (A9), and the PIN entry locks out for 30 seconds after 5 wrong attempts (A13).
  - Wrote the mission's mandated test scenarios verbatim with the exact amounts given (`src/domain/missionScenarios.test.ts`, scenarios A-E) plus the backup/restore scenario F (`src/db/backupRepo.test.ts`) — 74/74 tests passing, `tsc --noEmit` clean, production build succeeds, Android debug APK rebuilt and verified (`aapt dump badging`).
  - Created `AUDIT.md` (21 confirmed findings, 17 now fixed and marked so), `ARCHITECTURE.md`, `FINANCIAL_RULES.md` (the formulas are now specified once, precisely, with a table), `TEST_REPORT.md` (real test output, not invented), `CHANGELOG.md`.
- **Explicitly NOT done this session (see AUDIT.md section 5 for why):**
  - Real stock/inventory system (A11) — needs a product decision (full stock tracking vs. clarifying the current field as purely indicative) before implementing, to avoid building the wrong thing.
  - Signed release APK (A14) — only a debug build exists; release signing is the last step before any commercial distribution, deliberately sequenced last.
  - `android:allowBackup` (A18) and backup encryption (A19) — flagged as product/security tradeoffs for the user to weigh, not changed unilaterally.
- **Next development action:** get the user's decision on the stock question (A11), then move to Phase 5 (customers/deliveries polish) and Phase 7/8 (deeper security pass, release-signed APK) when ready to approach commercialization.

### Session 7 — 2026-12-04 (continued): user-requested counter-audit
User asked for a fresh audit of 5 specific concerns before any changes — all 5 confirmed by reading the code AND by writing/running reproduction tests first (not just code review), then fixed with a test proving each fix.

1. **`realizedProfit()` ignored delivery status entirely** — reproduced exactly (a cancelled, never-shipped order showed a "realized profit" deducting packaging/delivery costs that were never actually spent; a brand-new order computed identically to a delivered one). Fixed with `costsAreEngaged()`/`engagedOrderCosts()`: operational costs only count once the order has reached "preparing" or beyond, or has a recorded dispatch date. Cost of goods is unaffected (it's capital already tied up in inventory, independent of this order's outcome).
2. **Product/area profitability ignored operational costs** — confirmed `areaProfitability` only subtracted cost of goods (not packaging/delivery/ads) despite claiming to rank by "bénéfice réel", and `productProfitability` was pure gross margin. Fixed: area profitability now uses `estimatedNetProfit()` (full cost accounting); product profitability allocates each order's engaged operational costs across its lines proportionally to revenue share, with the UI explicitly labeling this an estimate.
3. **No transaction validation** — reproduced exactly (a 50,000 refund against a 5,000 advance was silently accepted, net collected went to -45,000; a negative amount reached the domain layer unfiltered). Fixed with `validateTransaction()` in `src/domain/transactions.ts`, enforced both in the UI form and in `ordersRepo.addTransaction` (defense in depth).
4. **Pre-session-6 JSON backups (v1) were rejected, not migrated** — a real regression, confirmed by constructing a genuine v1-shaped backup object and showing `isValidBackupFile` rejected it outright. Fixed with `migrateLegacyBackup()` + `parseBackupFile()`, which detect the v1 shape and convert it (same approach as the live-DB migration: `amountCollected` → initial transaction, counter reconstructed from the highest order number present).
5. **PWA manifest declared `lang: "en"`** — confirmed by actually building and inspecting `dist/manifest.webmanifest`, not just reading the config (vite-plugin-pwa injects `en` by default when `lang` is omitted). Fixed by adding `lang: 'fr'` + `dir: 'ltr'`; re-verified by rebuilding and re-inspecting the output file. Orientation (`portrait`) was examined and kept as-is — the UI isn't responsive to landscape/tablet layouts, so locking portrait avoids a worse broken experience.

All 5 fixes are covered by 23 new automated tests (97 total passing), `tsc --noEmit` clean, production build verified. **Not done this pass:** the Android APK was not rebuilt (the toolchain, installed outside the project directory, does not survive between sessions in this environment and wasn't reinstalled this time) — flagged clearly rather than silently skipped; rebuild before the next on-device test.

### Session 8 — 2026-12-04 (continued): large "Android-only, simplicity-first" mission
User gave a very large brief (24 sections) refocusing the product as Android-only (PWA removed), demanding a country/currency onboarding wizard for 24 Francophone African countries, richer automation (delivery-zone fee memory, customer/product auto-fill — much of which already existed), a general expenses module, encrypted backups, and a simplified mobile UX. Explicitly asked for a Phase 1 audit + plan before any code changes, which was delivered and discussed before implementation started (decisions: stock stays indicative with a documented extension point; all 24 countries supported from day one; backups get optional AES-GCM encryption via Web Crypto).

**Implemented this session (Phase 2/3, foundations):**
- **Dexie schema v3** (`src/db/schema.ts`), migration tested against a genuine v2-shaped database (`src/db/migration-v3.test.ts`): `Settings.countryCode`, `Customer.secondPhone/countryCode/landmark`, `Product.packagingCost`, three new tables (`expenses`, `deliveryZonePricing`, `orderStatusHistory` — schema only for the last one, not wired into the UI yet).
- **24-country reference table** (`src/domain/countries.ts`): ISO code, name, currency, phone code, suggested payment methods per zone (UEMOA/CEMAC/other/Maghreb) — exactly the list the user specified, double-checked to total 24. `src/domain/currencies.ts` now derives its list from this table instead of a hand-maintained one, so XOF/XAF (and every other currency) can never silently drift out of sync with the country list.
- **Country onboarding screen** (`src/features/onboarding/CountrySetup.tsx`), gating `PinGate` before the PIN setup screen on first launch: picking a country sets currency, WhatsApp country code, and suggested payment methods in one action — the user is never asked to pick a currency directly, which is what guarantees XOF and XAF can never be mixed up (each country maps to exactly one). Also added a "Pays" selector in Settings for changing it later (updates currency/phone-code defaults only, never silently overwrites an already-customized payment methods list).
- **Delivery-zone pricing memory** (`src/domain/deliveryPricing.ts`, `src/db/deliveryZonePricingRepo.ts`): the exact "Pikine → 1500 FCFA" example from the brief — saving an order with a city/neighborhood remembers the fee/courier used; the next order to the same zone suggests it automatically, only when the fields are still untouched (never overwrites a seller's own edit).
- **Order form restructured**: city/neighborhood/address/landmark moved out of the customer picker (identity only: name/phone) into the "Livraison" section where they belong per the brief's 4-step structure, eliminating a field duplication that would otherwise have existed between "Client" and "Livraison".
- **Customer/product forms** gained the new fields (second phone, country, landmark; packaging cost), with the product catalog explicitly labeling quantity as indicative (not a real stock count) per the user's decision.
- **Optional AES-GCM backup encryption** (`src/domain/backupEncryption.ts`): password-derived key via PBKDF2 (Web Crypto, no new dependency — same API already used for PIN hashing), envelope format distinct from a plain backup so a restore flow can detect it needs a password before attempting to parse. **Not yet wired into `BackupPage.tsx`'s UI** (checkbox + password prompt) — the crypto primitives are done and tested, the export/import screen wiring is next.
- **PWA fully removed**: `vite-plugin-pwa` uninstalled, `src/pwa.ts` deleted, `vite.config.ts` stripped back to React + Tailwind only, `main.tsx` no longer registers anything. Verified by rebuilding and confirming no `manifest.webmanifest`/`sw.js` are produced anymore.
- New `AUTOMATION_RULES.md` documenting every real automation (what triggers it, what it does, how to override it) — explicitly distinguishing what's implemented from what's planned but not yet built, so this file can never be mistaken for a roadmap.
- 111/111 tests passing (13 new: onboarding, delivery pricing, migration v3), `tsc --noEmit` clean, production build succeeds.

**Explicitly NOT done yet (next session):**
- Backup encryption UI (checkbox + password prompts on export/import in `BackupPage.tsx`) — domain logic ready, not wired up.
- General expenses module UI (`Expense` type and table exist in the schema; no repository, no screen yet).
- ~~4-step order creation wizard — the order form still works as one scrolling page with clearly separated sections.~~ Done in Session 12 (real step navigation with pills + Suivant/Précédent).
- ~~"Mode simple / mode avancé" toggle — all fields are currently always visible.~~ Done in Session 13.
- ~~Order status change history — the `orderStatusHistory` table exists in the schema but nothing writes to it yet.~~ Done in Session 11.
- ~~Payment-method-frequency suggestions, duplicate-customer detection~~ Done in Session 14. Still pending: courier memory independent of a zone, product-frequency suggestions — listed as not-yet-built in `AUTOMATION_RULES.md`.
- ~~Android APK was not rebuilt this session.~~ Done in Session 15.

### Session 9 — 2026-12-04 (continued): finishing the Session 8 mission items
Continuing straight through on the same "do everything necessary, this app is for sale" instruction, without waiting to be asked again.

- **Backup encryption wired into the UI** (`src/features/backup/BackupPage.tsx`): an "Chiffrer la sauvegarde" checkbox reveals a password + confirmation field (minimum 6 characters) on export; import auto-detects an encrypted envelope (`isEncryptedBackupEnvelope`) and prompts for the password via a new reusable `src/components/PasswordPromptDialog.tsx` (promise-based, same pattern as the existing confirm dialog), retrying on a wrong password rather than failing the whole import.
- **General expenses module, end to end**: `src/domain/expenses.ts` (categories, totals, totals-by-category sorted descending), `src/db/expensesRepo.ts`, `src/features/expenses/ExpensesPage.tsx` (date-range filter, currency-split warning, category breakdown) and `ExpenseFormPage.tsx` (create/edit/delete, optional link to an order), reachable from the "Gestion" tab (renamed from "Plus"). The dashboard now shows general expenses and "bénéfice réel après dépenses générales" alongside the existing per-order profit figures — kept as a separate figure rather than folded into per-order cost fields, specifically to avoid double-counting a cost that was already counted as `additionalExpenses` on an order.
- **Delivery-zone pricing memory finished wiring into the order form** (`OrderFormPage.tsx`): suggests the remembered fee/cost/courier for a city+neighborhood only on a brand-new order with untouched fields, and records actual usage on submit via `recordZoneUsage`.
- 122/122 tests passing at the end of this session (see below for the exact new ones), `tsc --noEmit` clean, production build succeeds.

### Session 10 — 2026-12-04 (continued): backup format gap found during self-review

While continuing the "do everything necessary, don't neglect anything" instruction, re-reviewed the backup/restore path against the brief's explicit requirement to back up *"toutes les tables"* and found that `expenses`, `deliveryZonePricing`, and `orderStatusHistory` — all added in Session 8/9 — were silently missing from `src/domain/backup.ts` and `src/db/backupRepo.ts` (still on the version-2 shape). A seller who created expenses or relied on remembered delivery-zone pricing would have silently lost that data on any backup/restore cycle. Fixed before being asked, per the standing "this is a commercial product" instruction:

- `src/domain/backup.ts`: `BackupFile` bumped to **version 3**, now includes `expenses`, `deliveryZonePricing`, `orderStatusHistory`. Added `migrateV2Backup()` (backfills the three new tables as empty, plus the customer/product fields added since v2) alongside the existing `migrateLegacyBackup()` (v1→v3, extended the same way). `parseBackupFile()` now tries v3, then v2→v3, then v1→v3, in that order.
- `src/db/backupRepo.ts`: `exportBackup()`/`restoreBackup()` now read/write all 8 tables inside one atomic Dexie transaction (had to switch to Dexie's array-of-tables transaction overload once past 5 tables — `tsc -b`'s stricter project-reference build caught the overload mismatch that plain `tsc --noEmit` had missed, confirming the extra build step is worth keeping in the verification routine).
- Added 6 new tests in `src/domain/backup.test.ts` proving the v2→v3 and v1→v3 migrations actually preserve existing data and backfill the new tables correctly (not just asserted — executed against concrete fixture objects).
- Verified with real executed tests, not just code review: 122/122 tests passing, `tsc --noEmit` clean, `npm run build` (the stricter `tsc -b` + `vite build`) succeeds.

### Session 11 — 2026-12-04 (continued): order status history wired up

- `src/db/ordersRepo.ts`'s `updateOrder()` now compares `deliveryStatus`/`confirmationStatus` against the existing order before writing the patch, and appends an `OrderStatusChange` row to the (until now unused) `orderStatusHistory` table for each field that actually changed — never for a no-op "update" that happens to include the same value, and never faked on order creation (there is no meaningful "from" state for a brand-new order). Added `listOrderStatusHistory(orderId)`.
- `src/features/orders/OrderDetailPage.tsx` now shows a "Historique des statuts" card (hidden entirely when there's no history yet) listing each change with both labels translated and a timestamp.
- New `src/db/ordersRepo.test.ts` (4 tests) proving: no history on creation, an unrelated field change doesn't create an entry, a changed field does (with correct from/to values), and multiple changes accumulate in order.
- 126/126 tests passing, `tsc --noEmit` clean, `npm run build` succeeds.

### Session 12 — 2026-12-04 (continued): literal 4-step order wizard

The order form previously had the right fields but as one long scrolling page with section headers — the brief explicitly asked for "quatre étapes simples" with actual step navigation, not just visual grouping. Implemented properly:

- `src/features/orders/OrderFormPage.tsx` rewritten around `STEPS = ['Client', 'Produits', 'Livraison', 'Paiement']` and a `step` index: Step 1 (Client) = customer picker + order source + confirmation status + internal notes; Step 2 (Produits) = item list + totals; Step 3 (Livraison) = address/delivery-status/courier/delivery-fee fields plus packaging/advertising/other costs (grouped there since they're all "what it costs to fulfill this order"); Step 4 (Paiement) = payment method + optional initial payment for a new order. A row of 4 clickable step pills at the top shows progress and lets the seller jump to any step directly (editing an existing order shouldn't force strict linear re-entry); "Suivant"/"Précédent" buttons move one step at a time, and "Créer la commande" only appears on the last step.
- Validation failures now jump back to the relevant step (e.g. submitting with no product jumps to step 2) instead of just showing a toast on whatever step the seller happened to be on.
- New `src/features/orders/OrderFormPage.test.tsx` (5 tests, real React Testing Library rendering, not just code review): step 1 starts visible with the others hidden, Suivant/Précédent move one step, clicking a pill jumps directly, submitting with no product bounces back to the Produits step without creating anything, and a full run through all four steps actually creates the order in the (fake-indexeddb) database and navigates to its detail page.
- 131/131 tests passing, `tsc --noEmit` clean, `npm run build` succeeds.

### Session 13 — 2026-12-04 (continued): mode simple / mode avancé

Last remaining explicitly-requested item from the Session 8 brief that wasn't yet built.

- `Settings.uiMode: 'simple' | 'advanced'` (new field, **Dexie schema v4** with an upgrade function defaulting existing rows to `'simple'` — found and fixed by `tsc -b`'s stricter project-reference build, not plain `tsc --noEmit`, which is why both are kept in the verification routine, see Session 10). Defaults to `'simple'` for new installs too, since that's the friendlier default for a non-technical seller.
- `src/features/settings/SettingsPage.tsx`: a "Mode d'affichage" card with two buttons (Simple/Avancé) and a one-line explanation of what simple mode hides.
- `src/features/orders/OrderFormPage.tsx`: in simple mode, hides "Frais de livraison supplémentaires", the three date fields (expédition/livraison/retour), "Publicité", "Autres frais", and "Notes internes" — kept visible always: customer info, products, delivery status/courier/fee/cost paid, packaging cost, payment. Advanced mode shows everything, unchanged from before.
- New tests: `src/db/migration-v4.test.ts` (real v3→v4 upgrade backfills `uiMode: 'simple'` without touching existing settings), 2 new cases in `src/features/orders/OrderFormPage.test.tsx` proving simple mode actually hides those fields and advanced mode actually shows them (real rendering, not just reading the code).
- 134/134 tests passing, `tsc --noEmit` clean, `npm run build` succeeds.

### Session 14 — 2026-12-04 (continued): two more automations from the Session 8 backlog

- **Moyen de paiement le plus utilisé** (`src/domain/paymentMethodStats.ts`): on a brand-new order, once past orders have loaded, the "Paiement" step's method field is pre-set to whichever method was used most often historically (restricted to methods still configured in Settings), unless the seller has already touched that field. 3 unit tests + 1 real-rendering test in `OrderFormPage.test.tsx` (seeds 3 past orders, confirms the Select actually shows the majority method).
- **Avertissement de doublon client** (`src/domain/duplicateCustomer.ts`): comparing phone numbers as digits-only (ignoring spacing/punctuation) against both `phone` and `secondPhone` of every existing customer, a non-blocking amber warning banner appears — on `CustomerFormPage.tsx` (with a link to the existing customer) and on the inline "new customer" form inside the order wizard's `CustomerPicker.tsx`. Never blocks creation: a shared phone number can be legitimate (e.g. a family member ordering on someone else's line). 5 unit tests + 2 real-rendering tests in a new `CustomerFormPage.test.tsx`.
- Both of these were the last two items on the "not yet built" automation list from Session 8/9, besides courier memory independent of a zone and product-frequency suggestions (lower priority, left for a future session — `AUTOMATION_RULES.md` updated to reflect exactly what's done vs still pending).
- 146/146 tests passing, `tsc --noEmit` clean, `npm run build` succeeds.

### Session 15 — 2026-12-04 (continued): Android APK rebuilt with all of this session's changes

The actual sellable deliverable is the Android app, not the source code in isolation — rebuilt it to confirm everything above actually compiles and packages correctly on the real toolchain, not just in `tsc`/Vitest.

- Reinstalled the toolchain via `scripts/setup-android-sdk.sh` (OpenJDK 21 Temurin + Android SDK platform 34 / build-tools 34.0.0 — does not persist across sandbox resets, see earlier sessions), `chmod +x android/gradlew`.
- `npm run build` → `npx cap sync android` → `JAVA_HOME=... ANDROID_HOME=... ./gradlew assembleDebug` — **BUILD SUCCESSFUL**, no errors, no Kotlin/Gradle version conflicts (the Capacitor 8.x pin from earlier sessions still holds).
- Output: `android/app/build/outputs/apk/debug/app-debug.apk` (5.4 MB), copied to `build-output/commande-sure-debug.apk` for easy access (the convention already established by `scripts/build-android.sh` since Session 3 — a stray second `builds/` folder created in this session by mistake was removed in Session 18's cleanup pass, consolidating on this one path).
- This APK includes every change from Sessions 8 through 14: 24-country onboarding, delivery-zone pricing memory, general expenses, encrypted backups (now format v3, with expenses/zones/status-history included), order status history, the 4-step order wizard, simple/advanced mode, payment-method suggestion, and duplicate-customer warnings.

### Session 16 — 2026-12-04 (continued): "CRITICAL FIXES AND QUALITY IMPROVEMENTS" audit

User gave a large corrective-engineering brief (12 priorities) explicitly forbidding a rebuild-from-scratch, demanding a Phase-1 audit before any code change, and insisting financial accuracy is the single most important requirement ("A simple application with reliable numbers is more valuable than a complex application with misleading statistics"). Delivered a Phase 1 audit (file/line references for every confirmed bug) before touching any code, then implemented fixes phase by phase with tests reproducing the brief's own worked examples.

**Priority 1 — Financial engine (the most impactful fixes this session):**
- **Confirmed and fixed a real bug:** `outstandingAmount()` (`src/domain/profitability.ts`) didn't check delivery status at all — a refused/returned/cancelled order still showed its unpaid balance as money owed. Fixed: returns 0 for `refused`/`returned`/`cancelled` (new `CLOSED_NO_DEBT_STATUSES` in `types.ts`), and never goes negative on an overpayment (new `overpaymentAmount()` surfaces that separately).
- Added the full A–E indicator breakdown the brief asked for, as genuinely separate functions rather than one blended number: `expectedProfit()` (A, projection over active orders), `realizedSalesMargin()` (B, delivered orders only), `actualCashFlow()`/`cashCollectedInRange()` (C, pure transaction/expense based), `deliveryLossDetail()`/`totalDeliveryLosses()` (D, never guesses an unconfirmed product's fate — flags it for clarification instead of assuming lost), `recoveredInventoryValue()` (E).
- `statistics.ts`: product/city profitability now report `grossMargin`, `profit` (estimated), and `realizedMargin` (delivered-only, `null` = "données insuffisantes" rather than inventing 0) as three distinct numbers.
- Exact brief scenarios (100000/30000/REFUSED → 0 outstanding; 50000/60000 → 0 outstanding + 10000 overpayment) reproduced and passing in `src/domain/financialAuditScenarios.test.ts` (all 12 of Priority 11's named financial scenarios, individually).

**Priority 2 — Date-based statistics:** confirmed bug in `dashboardSeries.ts` — the daily chart grouped both revenue AND cash collected by `order.createdAt`, misattributing a later payment to the order's creation day. Fixed: revenue still uses order creation date (an order statistic), cash flow now uses each transaction's own date, scanning every order regardless of creation date so a payment is never missed or misattributed. `DashboardPage.tsx` rebuilt around this split (`cashCollectedInRange` for the period's real received/refunded, separate from order-count/pipeline stats).

**Priority 3 — Currency parsing:** confirmed bug — the old `parseAmount()` only did `.replace(',', '.')`, so `"20 000"` parsed as `20` (1000x wrong) and `"20.000"` for a 0-decimal currency silently truncated to `20`. New dedicated module `src/domain/currencyParser.ts` (`parseCurrencyInput`/`validateAmountInput`) correctly handles every space variant (regular/non-breaking/narrow-non-breaking/thin) as thousands grouping, distinguishes decimal vs. thousands separators per-currency based on actual decimal precision (0/2/3), and rejects ambiguous input with an explanation instead of silently returning 0. Wired into every amount field that matters at submit time (order costs, item prices, product costs, expense amounts) so invalid input blocks saving with a visible error — never silently saved as 0.

**Priority 4 — Backup security:**
- PBKDF2 iterations raised from 100,000 to 600,000 (measured: ~115ms/derivation on this dev machine, see SECURITY.md); iteration count now stored per-envelope so old 100,000-iteration backups remain decryptable.
- **Confirmed and fixed a real bug:** restoring a backup always wrote an **unencrypted** safety copy of current data automatically — a genuine data-exposure bug. Fixed: the user is explicitly asked whether to create a safety backup at all, and whether to encrypt it, before anything is written — never automatic, never silently unencrypted.
- Export password requirements raised (8+ chars, letter+digit), password visibility toggle added (new `PasswordInput` component).
- `findBackupIntegrityIssues()` added: rejects a structurally-valid-but-corrupted backup (duplicate IDs, dangling customer/product/order references, invalid currency codes, invalid transaction amounts) before it ever touches the database.

**Priority 5 — Local security:**
- PIN hashing moved from a single SHA-256 digest to PBKDF2-HMAC-SHA256 (50,000 iterations — deliberately much lower than the backup KDF since this runs on every unlock attempt). Old PINs keep working via a legacy verification path and are transparently upgraded to PBKDF2 on the next successful unlock.
- **Confirmed and fixed a real bug:** failed-attempt lockout was pure React state — restarting the app reset it to 0 instantly, making the 30-second lockout trivially bypassable. Fixed: lockout state is persisted to Settings and read back on mount (new Dexie schema v5). Verified with a real component test that mounts a fresh `PinEntry` instance with a lockout already recorded in the database and confirms it's still locked.
- `android:allowBackup` changed from `true` to `false` (Android Auto Backup could otherwise silently copy unencrypted IndexedDB data to the cloud, bypassing the app's own encrypted-backup feature entirely).

**Priority 6 — Stock wording:** already labeled "indicative" since an earlier session; no further change needed (verified, not re-done).

**Priority 7 — Country/payment configuration:** confirmed Sénégal's payment list still said "Free Money" (web-search-verified: rebranded "Mixx by Yas" in Nov. 2024). Fixed, and — since "do not assume every country uses the same payment providers" was explicitly flagged — replaced the single shared UEMOA payment-method list with per-country lists based on web-search-verified current market data (Côte d'Ivoire/Mali/Burkina Faso/Niger/Bénin/Togo each genuinely differ in which mobile money operators are actually present).

**Priority 8 — Image storage:** confirmed bug — product photos were stored as whatever `FileReader.readAsDataURL()` produced, no resizing/compression, so a phone photo could be several MB in IndexedDB. Fixed with a dependency-free Canvas-based resize (`src/lib/imageResize.ts`, max 800px, JPEG quality 0.75). Verified against a **real Chromium engine** (not jsdom, which can't do canvas/image decoding) via `scripts/verify-image-resize.mjs`: a real 2.16 MB 2000×1500 generated image compressed to 9.9 KB at 800×600, aspect ratio preserved.

**Priority 9 — Accessibility:** confirmed via real contrast-ratio computation — `text-slate-400` (the app's default muted-text color) on a white background measures 2.56:1, well below WCAG AA's 4.5:1 for normal text. Fixed: light-mode secondary text bumped to `text-slate-500` (4.76:1, passes AA), with an explicit `dark:text-slate-400` pairing added everywhere it was missing so dark mode keeps its own already-good contrast (7.66:1, re-verified against the ratio before this fix: dark mode was never broken, only light mode was). All sub-12px text sizes (`text-[10px]`/`text-[11px]`) bumped to 12px. The `PageHeader` back button touch target enlarged from 36px to 44px. **Caught and fixed a self-inflicted regression during this same pass:** a blanket find-and-replace of `text-slate-400`→`text-slate-500` initially also hit the dashboard's always-dark gradient hero card (which needs light text regardless of the app's light/dark theme setting, since its background is a fixed dark gradient) — caught during the user-requested line-by-line re-check and corrected back to `text-slate-300`. Verified end-to-end against the app's actual compiled Tailwind v4 CSS in a real Chromium engine (`scripts/verify-contrast.mjs`), not just hex-math — confirmed 4.76:1 (light) / 7.66:1 (dark) for the fixed text, and 12.01:1 for the hero card regardless of theme.

**Priority 10 — Production release build:** `android/app/build.gradle` had no `signingConfig` for `release` at all — there was no way to produce an installable release APK. Added a `signingConfig` reading from a gitignored `keystore.properties` (template committed as `keystore.properties.example`), bumped `versionCode`/`versionName` (2 / "1.1.0"), confirmed `debuggable=false` is the release build type's default (never overridden). **Verified end-to-end**: generated a disposable test keystore, built a real signed release APK (`./gradlew assembleRelease`), confirmed via `apksigner verify` that it's validly signed and via `aapt dump badging` that it is NOT debuggable — then deleted the test keystore (a real one must be generated by whoever holds it, per the new `RELEASE.md`, never committed).

**Priority 11 — Automated testing:** every fix above was reproduced by a failing test first, then fixed. New test files: `currencyParser.test.ts` (26), `financialAuditScenarios.test.ts` (14, the brief's own 12 named scenarios plus 2 data-integrity checks), `dashboardSeries.test.ts` (4), `countries.test.ts` (5), `backupEncryption.test.ts` additions (2), `backup.test.ts` additions (6, integrity checks), `pin.test.ts` rewrite (6), `migration-v5.test.ts` (1), `PinEntry.test.tsx` (4), `BackupPage.test.tsx` (3, real DOM interaction proving the unencrypted-auto-backup bug is actually fixed), `imageResize.test.ts` (5, pure math; full pipeline verified separately via a real browser, see Priority 8), `ordersRepo.test.ts`/`OrderFormPage.test.tsx` additions. **241 tests passing**, `tsc --noEmit` clean, `npm run build` clean.

**Priority 12 — Documentation:** `FINANCIAL_RULES.md` extended with the A–E indicator definitions, the corrected outstanding/overpayment rule, the date-usage rule, and the currency-parsing rule. New `SECURITY.md` (PIN/backup/Android-backup policy, explicit "what this does NOT protect against" section). New `RELEASE.md` (signing process, versioning, debug→release migration risks). This file and `CHANGELOG.md`/`TEST_REPORT.md` updated.

**Then, per a follow-up explicit instruction ("revérifie bien tous... ligne par ligne... améliorer l'accessibilité et la compréhension"), did a dedicated re-verification pass:**
- Re-read `profitability.ts`, `statistics.ts`, `currencyParser.ts`, `transactions.ts`, and `types.ts` line by line against the brief's intent — found them logically sound (no further bugs beyond what's listed above).
- Found and fixed the hero-card contrast regression described under Priority 9 above.
- Reordered `OrderFormPage.tsx`'s submit-time validation to check steps in the same order as the wizard itself (Client → Produits → Livraison → Paiement) instead of jumping between steps unpredictably when multiple fields are invalid — clearer guidance for the seller. Updated/added tests accordingly.
- Simplified dashboard/statistics wording for a non-technical audience: "Marge réalisée sur ventes livrées" → "Bénéfice sur les commandes livrées", "Flux de trésorerie réel" → "Argent réellement reçu et dépensé", "Réalisé : données insuffisantes (aucune livraison)" → "Réel : pas encore de commande livrée", etc. — same precise meaning, plainer French.
- Confirmed no remaining light-mode-only low-contrast text or duplicate dark-mode color classes anywhere in `src/**/*.tsx` after the Priority 9 fix.

### Session 17 — 2026-12-04 (continued): "REUSE EXISTING OPEN-SOURCE PROJECTS" mission

User's brief explicitly required: audit real candidate libraries by actually installing and testing them (not reading docs only), present an integration plan before touching app code, then implement. Followed that order exactly.

**Phase 1-3 (audit, presented before any code change):**
- Installed `dinero.js`, `@internationalized/number`, `zod`, `fast-check` for real (`npm install --no-save`) and ran actual scripts against them, rather than trusting documentation claims.
- **Dinero.js:** found a genuine bug it would fix — `statistics.ts`'s per-line `Math.round(cost × share)` allocation can drift from the real total (proved: 100 split three equal ways gives 33+33+33=99, not 100). Also found a real incompatibility: `dinero.js/currencies`' MRU (Mauritania) entry uses base-5/exponent-1 (textbook ISO), but researched that khoums are practically obsolete and every real-world source treats MRU as 2-decimal — adopting Dinero's currency table wholesale would have broken Mauritania. Decision: use `allocate()` only, with the app's own currency descriptor, never Dinero's bundled table.
- **@internationalized/number:** tested its `NumberParser` against the exact cases a previous session's mission required ("20.000"/"20,000" for XOF must both mean 20000) — it rejected one and misparsed the other, because it's strictly locale-correct (fr-FR doesn't use "." at all) while our sellers deliberately mix conventions. Rejected, with the measured evidence, in favor of keeping the already-correct `currencyParser.ts`.
- **Zod:** confirmed a real validation gap (`isValidBackupFile` only checked `isPlainObject`, not actual field types) and that Zod can't express the one cross-record rule we need (refund ≤ already collected) — it complements, not replaces, `validateTransaction`/`findBackupIntegrityIssues`.
- **fast-check:** ran a real property test against `outstandingAmount`/`overpaymentAmount` (500 random orders, zero failures) before deciding — confirmed smooth Vitest integration.
- Presented this as the Phase 1-3 report, then proceeded into Phase 4 in the same turn.

**Phase 4-5 (integration):**
- `src/domain/statistics.ts`: `productProfitability`'s cost allocation rewritten using `dinero.js`'s `allocate()` with the app's own `{code, base: 10, exponent}` descriptor (never Dinero's own currency table) — allocated shares now always sum exactly to the real order cost. New tests reproduce the 99-vs-100 drift and prove the fix.
- `src/domain/schemas.ts` (new): one Zod schema per entity (Transaction, OrderItem, Customer, Product, Order, Expense, DeliveryZonePricing, Settings), each checked against its real TypeScript interface via `satisfies` so the two can never silently drift apart.
- **Bundle-size measurement, not assumption:** first wired in regular `zod` — measured a real +25KB gzip jump on the Backup screen's bundle. Switched to `zod/mini` (tree-shakable functional API, per Zod's own docs) — measured +7KB gzip instead. Zod's own documentation names "a user base with slow mobile network connections in rural or developing areas" as precisely the case where this matters — this app's explicit target audience.
- `src/domain/backup.ts`'s `findBackupIntegrityIssues` now runs every customer/product/order/expense/zone-pricing/status-history record through its Zod schema, catching real gaps the old shallow check missed (negative prices, missing required fields) — capped at 5 reported issues per entity so a badly corrupted file doesn't produce an unreadable wall of text.

**Phase 6 (immutable payment history):**
- **Confirmed and fixed a real violation of the mission's explicit requirement:** `removeTransaction()` in `ordersRepo.ts` genuinely deleted a transaction from the array — no trace left. Replaced with `voidTransaction(orderId, transactionId, reason)`: marks `voidedAt`/`voidReason` on the existing record, which stays in the array with its original amount/date/method/reference untouched forever. `netCollected`/`totalPaid`/`totalRefunded` exclude voided transactions from their totals without ever removing them from the visible history.
- New `validateVoid()`: rejects double-voiding, and rejects voiding a payment that a recorded refund already depends on (would make net collected go negative).
- `TransactionPanel.tsx` UI: "Suppr." replaced with "Annuler" (prompts for a reason), voided transactions shown struck-through with their void date/reason instead of disappearing.
- New Dexie schema v6: backfills `voidedAt: null, voidReason: ''` on every existing transaction (never touching amount/date/method) — old installs keep working exactly as before, nothing was ever "voided" retroactively.
- Updated every `Transaction`-constructing call site (backup v1/v2 migrations, schema v1→v2 live migration, every test fixture) to include the new fields.

**Phase 7 (property-based tests):**
- New `src/domain/financialInvariants.property.test.ts` using `fast-check`+`@fast-check/vitest`: 16 properties covering the mission's 10 listed invariants (outstanding never negative, refund never exceeds collectible, void preserves the original record, failed orders never count as completed sales, pending orders never count as realized profit, determinism, currency split never mixes, invalid values always rejected, dashboard totals reconcile with records), each run over 300 randomly generated scenarios (≈4,800 cases total, zero failures). `fast-check` confirmed dev-only (never in the shipped bundle).

**Phase 8 (compatibility):** ran every migration test (v1 through v6) together — all pass. Verified a real backup export→restore round-trip still works (`backupRepo.test.ts`).

**Important methodological finding this session:** `npx tsc --noEmit` (without `-b`) reads the root `tsconfig.json`, which only contains project references and `"files": []` — it checks **nothing** in this project. Only `npm run build` (`tsc -b`) actually type-checks the code. Several real type errors (missing `voidedAt`/`voidReason` in Zod schemas and test fixtures) were only caught after switching to `npm run build` as the verification command — `tsc --noEmit` alone had silently let them through. This is now the standing verification command for the rest of the project.

- 290/290 tests passing (49 new), `npm run build` clean, production bundle re-measured (BackupPage +7KB gzip from `zod/mini`+schemas, StatsPage +~1.3KB gzip from `dinero.js`'s `allocate`+`dinero`+`toSnapshot` — both isolated to their own lazy-loaded chunks, `fast-check` confirmed absent from any shipped chunk).

### Session 5 — 2026-12-03 (continued)
User asked for an actual hands-on UI audit (not just code review) — install Playwright, click through every tab, create a real order, and look for illogical/broken things, taking the time to do it properly.

- Installed Playwright + Chromium (`npm install -D playwright && npx playwright install --with-deps chromium`) since this agent has no interactive browser access otherwise. Wrote `scripts/pw-audit.mjs`, a reusable end-to-end script that: completes PIN setup, navigates every tab via real clicks (not URL navigation — see finding below), creates a product, a customer, and a full order, toggles light/dark mode, and screenshots ~30 states while capturing any browser console errors or uncaught exceptions.
- **Finding (not a bug, confirms correct security behavior):** navigating via a hard page reload (`page.goto()`) always re-prompts for the PIN, even mid-session. This is correct — the unlock state is intentionally in-memory only and must not survive an app/process restart, or the PIN would be pointless. Real in-app navigation (clicking tabs/links) does not re-prompt, as expected.
- **Real bug found and fixed — floating action button overlapped page content:** the Dashboard's FAB ("new order") sat directly on top of the "Revenu vs encaissé par jour" chart title in both light and dark mode. It was also pure duplication of the "Commande" tile already in the quick-actions grid above it. Fixed by deleting the FAB entirely (`src/components/Fab.tsx` removed) rather than repositioning it — this is the "useful or remove" audit the user asked for: it wasn't adding anything the quick-actions grid didn't already do, and it was actively broken, so it was removed rather than patched.
- **Real bug found and fixed — order source displayed in lowercase ("whatsapp") instead of "WhatsApp":** traced to the default seed data in `settingsRepo.ts`/`useSettings.ts` storing sources as lowercase codes (`'whatsapp'`) while `orderSourceLabel()` only fixed the display in a few places (stats, order list) and not others (the order form's own source field, which just echoed the raw value). Fixed at the source: default order sources are now stored pre-capitalized (`'WhatsApp'`, `'Instagram'`, `'Facebook'`, `'TikTok'`), so every display site is correct without needing a translation layer. Confirmed visually fixed in the rebuilt screenshots.
- **Real bug found and fixed — dark-mode hero card had almost no contrast against the page background:** the dashboard's "profit" hero card used a `slate-900→slate-800` gradient on a `slate-950` dark page background — nearly the same color, so the card barely read as a distinct element in dark mode (while looking fine in light mode). Fixed by changing the gradient to an emerald-to-navy brand gradient (`emerald-600 → emerald-700 → slate-900`) with a subtle ring border — now clearly visible and more on-brand in both themes. Verified via side-by-side light/dark screenshots.
- **UX cleanup — "useful or remove" audit applied to status filter chips:** the Orders and Deliveries screens rendered a filter chip for every one of the 10 possible delivery statuses regardless of whether any order actually had that status, creating long rows of mostly-dead filters (clicking most of them would just show an empty list). Changed both screens to only render chips for statuses that actually have at least one order. Also added a reusable `ScrollRow` component (`src/components/ScrollRow.tsx`) with a right-edge fade to visually hint when a chip row is still scrollable, for cases where it legitimately doesn't all fit.
- **Polish — product photo picker used the browser's unstyled native file input** (rendered literally as "Choose File / No file chosen" in English regardless of the app's French UI, since that text is locale-driven browser chrome, not something we render). Replaced with a custom tappable camera-icon tile consistent with the rest of the design, with the native input hidden but still fully functional underneath (standard accessible `<label><input type=file hidden></label>` pattern).
- Rebuilt and reverified everything after all fixes: re-ran the full Playwright script to visually confirm each fix in both light and dark mode (screenshots, not just code reading), `tsc --noEmit` clean, 37/37 unit tests pass, production build succeeds, Android debug APK rebuilt and reverified.
- `scripts/pw-audit.mjs` was kept in the repo as a reusable regression-check tool. **Removed in Session 18** (cleanup pass): by then it had gone stale — it assumed the pre-country-onboarding first-launch flow and a "Plus" nav tab (renamed to "Gestion" several sessions ago) — and actually failed outright when re-run (confirmed by executing it, not assumed) instead of silently doing nothing. Rewriting it to match the current 4-step order wizard/country setup/renamed tabs was judged disproportionate to keep as a maintained tool; `scripts/verify-contrast.mjs` and `scripts/verify-image-resize.mjs` (both re-verified working in that same session) remain as the project's real-browser verification scripts.

### Session 1 — 2026-12-03
- Performed open-source research (web search) on POS/CRM/offline-first projects: small-pos-open-source (MIT), salescloserpro.ai (Apache-2.0), several OpenPOS forks (MIT/GPL-2.0/AGPL-3.0), Posnic (AGPL-3.0), Odoo/ERPNext (LGPL/GPL-3.0), park-manager (unspecified license).
- Decision: no application forked; build custom domain logic on mature MIT/Apache-licensed libraries. Rationale documented in Section B.
- Decision: monetary values stored as integers (smallest currency unit), no decimal/float library needed.
- Created WORKLOG.md. Noted Supabase/Vercel are connected but disabled and not needed for the offline-first MVP.
- Got user decisions: single configurable currency, generic West/Central Africa market defaults, Android deferred to Phase 6, simple 4-digit PIN. Recorded in Section C.
- Scaffolded the Vite + React 18 + TypeScript project; installed Dexie, Zustand, React Router, jsPDF/autotable, PapaParse, vite-plugin-pwa, Vitest + Testing Library; configured Tailwind v4 via `@tailwindcss/vite`.
- Built the domain layer first and unit-tested it before touching any UI: `money.ts` (integer minor-unit arithmetic), `profitability.ts` (gross/net/realized profit, delivery loss, margin), `paymentStatus.ts`, `pin.ts` (Web Crypto hashing), `whatsapp.ts`, `statistics.ts`, `backup.ts` — 35 tests, all passing.
- Built the Dexie schema (`settings`, `customers`, `products`, `orders`, `counters` for atomic sequential order numbers) and repositories.
- Built every MVP screen: PIN setup/entry, Dashboard, Orders (list/detail/form), Customers (list/detail/form), Deliveries, Catalog, Statistics, Settings, Backup/export. Mobile-first bottom tab navigation, light/dark theme via a `.dark` class toggle driven by Settings.
- Generated and installed real PWA icons (192/512/512-maskable/apple-touch/favicon) via image generation + ImageMagick resize; configured the Web App Manifest and service worker (vite-plugin-pwa, autoUpdate).
- Performance pass: route-level code-splitting for every page, dynamic `import()` for jsPDF/autotable/PapaParse (only loaded when the user actually exports), and removed `recharts` in favor of a small dependency-free bar chart after it alone added ~150-200KB gzip to the initial bundle — replaced to respect the brief's low-end-Android requirement. Initial JS on the Dashboard route is now ~118KB gzip (shared vendor) + ~2KB page.
- Verified: `tsc --noEmit` clean, `npm run build` succeeds, dev server (`vite --host 0.0.0.0`) serves HTTP 200 with no errors in logs.
- **Not done this session:** manual UI click-through (no browser/screenshot tool available to this agent), Android/Capacitor packaging (Phase 6, deferred by design), formal QA pass (Phase 7).
- **Next steps:** user tries the live preview and reports issues; then proceed to any requested fixes, followed by Phase 6 (Android) and Phase 7 (QA) when the user is ready.
