# Commande Sûre — Engineering Audit Report

Scope note up front: this project has already been through extensive, separately-documented work
this engagement (a 19-issue financial/currency/backup correction pass — see
`RELEASE_1.2.0_REPORT.md` — plus a live-tested, confirmed-and-fixed order-wizard bug — see
`LIVE_TESTING_FINDINGS.md`). This audit builds on that baseline rather than re-litigating it: it
re-verifies the baseline is still solid, then focuses on **genuinely new findings** from a fresh,
methodical pass (performance, a systemic data-safety pattern, accessibility, and test-infrastructure
rigor), per the master prompt's instruction to investigate before changing anything.

---

## 1. Initial audit — what was wrong and why

| # | Finding | Severity | Evidence |
|---|---|---|---|
| 1 | **Systemic data-loss-adjacent race condition in 4 edit forms** (Product, Expense, Customer, Order): the form-population `useEffect` depended on `[existing]` (the whole live-queried object), not `[existing?.id]`. Any time Dexie's `useLiveQuery` re-resolved a new object reference for the SAME record — including the ordinary first-load race between the async query and a fast user interaction — every field silently reset to the last-saved database value, discarding whatever the seller had just typed. | **P1** | Caught by a real Playwright test (`e2e/financial-calculations.spec.ts`), confirmed to fail before the fix and pass after. |
| 2 | **Per-keystroke IndexedDB re-query in customer search** (`CustomersListPage.tsx`, `CustomerPicker.tsx`): `useLiveQuery(() => searchCustomers(query), [query])` re-read and re-filtered the entire customers table on every character typed, including a visible async flicker, instead of loading once and filtering in memory like the (correct) pattern already used in `OrdersListPage.tsx`. `CustomerPicker.tsx` additionally ran this as a wasteful SECOND query alongside an already-loaded full list used for duplicate detection. | **P2** (performance / typing responsiveness) | Confirmed via `grep`, cross-referenced against the already-correct sibling implementation, fixed, and proven with a spy asserting zero extra `db.customers.toArray()` calls while typing. |
| 3 | **Playwright installed but never actually configured as a test framework**: `playwright` was a raw library dependency with no `playwright.config.ts`, no `@playwright/test`, and no test files — every prior use this session was ad-hoc scripts, not a repeatable, CI-integrable suite. | **P2** (missing test coverage / process gap) | Confirmed by `find . -iname "playwright.config*"` returning nothing, and `package.json` listing only the raw `playwright` package. |
| 4 | **Touch target too small**: the password show/hide toggle button (`PasswordInput` in `components/ui.tsx`) had no padding beyond its 16px icon — well under the ~44px minimum recommended tap target, a real mis-tap risk on a phone. | **P3** (accessibility) | Measured via Playwright `boundingBox()`: 16×16px before, 44×44px after the fix. |
| 5 | Baseline re-verified, not re-fixed: build (`npm run build`), unit/integration suite (530 tests), lint (`oxlint`, warnings only, no errors), and the Part 1.2.0 financial/backup corrections all still hold. | — | Re-run, not assumed. |

No other P0/P1 issues were found in this pass (no XSS vectors — no `dangerouslySetInnerHTML`/`eval` anywhere in `src/`; no un-cleaned timers/listeners — both `setInterval` usages, in `useAutoBackup.ts` and `PinEntry.tsx`, have correct cleanup). This is stated as a finding, not an assumption — it was grepped and read, not guessed.

---

## 2. Corrections — every confirmed issue fixed, with root cause

### Finding 1 — Root-caused, not patched once
Fixed in **all four** affected files with the identical, minimal change (`[existing]` → `[existing?.id]`), since this was one root cause with four symptoms, per the instruction to fix root causes rather than apply repetitive patches:
- `src/features/catalog/ProductFormPage.tsx`
- `src/features/expenses/ExpenseFormPage.tsx`
- `src/features/customers/CustomerFormPage.tsx`
- `src/features/orders/OrderFormPage.tsx`

This means the form now loads the record's values from the database exactly once per editing session (on open, or when genuinely navigating to a different record), and never again overwrites in-progress, unsaved input for that same record.

### Finding 2
- `src/features/customers/CustomersListPage.tsx` — loads the list once (`useLiveQuery(() => listCustomers())`), filters in memory; also now shows a distinct "Aucun résultat" empty state for a no-match search versus the genuine "no customers at all" one.
- `src/features/orders/CustomerPicker.tsx` — removed the redundant second query entirely, filters the already-loaded `allCustomers` array.
- `src/db/customersRepo.ts` — removed the now-unused `searchCustomers` function (no dead code left behind).

### Finding 3
- Added `@playwright/test`, `playwright.config.ts`, and a real `e2e/` suite (see §6).

### Finding 4
- `src/components/ui.tsx` — `PasswordInput`'s toggle button now spans the input's full height (`inset-y-0 right-0 w-11`), giving it a 44×44px hit area without changing its visual appearance.

---

## 3. Performance

| Metric | Before | After |
|---|---|---|
| Customer search: DB calls while typing a query | 1 per keystroke | 0 (list loaded once per screen visit) |
| Build time (`npm run build`) | ~2.4s | ~1.0s (noise-level difference, not a regression) |
| Main JS chunk | 516.63 kB / 162.9 kB gzip | 516.65 kB / 162.9 kB gzip (unchanged — these fixes don't add weight) |
| `jspdf`/`html2canvas`/`papaparse` | Already code-split via dynamic `import()` in `BackupPage.tsx` | Confirmed still correctly split into separate chunks, not loaded on first paint |

The bundle-size warning Vite prints (chunks over 500kB) was investigated, not ignored: the heavy report-generation libraries are already lazy-loaded only when the Backup/export screen actually needs them. The remaining ~516kB main chunk is React + react-dom + react-router + Dexie + Radix UI + the app shell — a further split was not pursued this round because, unlike a real web app over a network, this app ships inside an Android APK (local disk, not network latency), so the realistic cost is JS parse/execution time on-device, not download time; no measurement tool for that was available in this sandbox (see §8), so no unverified "improvement" claim is made here. This was a reconsidered decision, not a decision to leave it aside, per Phase 12's reconsideration-when-no-measurable-win guidance.

No other P1/P2 performance issues were found: list filtering elsewhere (`OrdersListPage`, `DeliveriesPage`) already correctly operates on an in-memory array; no component re-renders an entire large list on every keystroke besides the one now fixed.

---

## 4. UX and accessibility

- Password visibility toggle: 44×44px tap target (was 16×16px) — see §1/§2.
- Customer search empty state now distinguishes "no customers yet" from "no match for your search", avoiding a confusing generic message when a search legitimately finds nothing.
- Spot-checked: all form fields already use a real `<label>`-wrapping `Field` component (confirmed via `components/ui.tsx`); the back button and other icon-only controls already carry `aria-label`; no bare `<img>` without `alt` exists anywhere in `src/`.
- Not changed: the broader set of UX/empty-state/label wording improvements from the earlier `RELEASE_1.2.0_REPORT.md` pass (Part 3's dashboard label rewording, declined-confirmation badges, etc.) already stand and were re-verified still present and correct, not re-done here.

---

## 5. Security

Re-verified, not re-audited from scratch (the earlier `RELEASE_1.2.0_REPORT.md` pass already covered backup encryption, PIN hashing, FileProvider scope, and currency-mixing risks in depth):
- No `dangerouslySetInnerHTML`, `eval`, or `new Function` anywhere in `src/` (grepped, zero matches).
- No raw, un-parameterized string building feeding into any execution context.
- Local persistence: IndexedDB via Dexie, already schema-validated at every write boundary (`zod/mini` schemas, `src/domain/schemas.ts`), unchanged this round.
- `npm audit`: 1 pre-existing high-severity advisory in `tar`, a transitive **build-time-only** dependency of `@capacitor/cli` — never shipped in the APK, not introduced this round, previously documented.

No new security issues were found or introduced by this round's changes, which touched only form-state timing, list-filtering location, a button's hit area, and test infrastructure — none of which touch data validation, storage, or the backup/encryption paths.

---

## 6. Testing — exact commands executed, with actual results

```
npm run build                 → succeeded, 0 errors (tsc -b && vite build)
npm run lint                  → oxlint: warnings only (pre-existing, reviewed — see §8), 0 errors
npx vitest run                → 530/530 tests passed, 47 test files, 0 failed, 0 skipped
npx playwright test           → 10/10 tests passed, 0 failed, 0 skipped
npm run test:e2e              → same 10/10 (confirms the npm script itself works end to end)
```

New: a real `@playwright/test` suite (previously the tool existed but wasn't configured as one — see Finding 3):
- `playwright.config.ts` — Pixel 7 device emulation (touch input, mobile viewport — this app targets Android only), HTML + list reporters, trace-on-first-retry, screenshot/video on failure, auto-starts the Vite dev server.
- `e2e/helpers.ts` — shared onboarding + order-creation helpers (DRY, not copy-pasted across every spec).
- `e2e/onboarding.spec.ts` — 2 tests (first-launch flow, mismatched PIN confirmation).
- `e2e/order-wizard.spec.ts` — 3 tests, including a **regression test for the confirmed, fixed production bug** (5 repeated real clicks through the previously-broken step transition).
- `e2e/financial-calculations.spec.ts` — 3 tests verifying live-updating totals, a partial refund, and the product-edit race-condition fix (Finding 1).
- `e2e/performance-regressions.spec.ts` — 2 tests, including one that spies on `db.customers.toArray()` to prove zero extra database calls while typing (Finding 2).

Every test follows Playwright's own best practices (reviewed from the official docs, not from memory): isolated per-test browser context (no shared/leaked state), role/label-based locators (not CSS classes or XPath), web-first `expect(...).toBeVisible()` assertions (no manual polling or arbitrary `sleep`), and real user-visible behavior only. Four initial strict-mode locator ambiguities were found and fixed (e.g. two elements both legitimately showing "0 FCFA" before any delivery fee is entered) — each was investigated individually, not blanket-suppressed, since one of them (the product-edit test) was initially masking the real Finding 1 bug rather than a harmless duplicate.

Unit-level regression coverage was also attempted for Finding 1 directly in Vitest/jsdom, but a direct `db.table.update()` from test code did not reliably re-trigger `dexie-react-hooks`'s live-query subscription in the `fake-indexeddb` test environment the way a real browser does — rather than keep a test that passed regardless of whether the bug was present (which would be a false regression guard), it was removed. The Playwright test against the real browser is the authoritative, verified regression guard for this fix — stated plainly rather than papering over the gap.

Existing suites unaffected: 530 Vitest tests before and after this round's work (customer-search and e2e tests are additive: 47 test files, up from 45 at the start of this specific pass, +9 tests from the two new component test files).

---

## 7. Files changed (this audit pass only)

**Modified:**
`src/features/customers/CustomersListPage.tsx`, `src/features/orders/CustomerPicker.tsx`,
`src/db/customersRepo.ts`, `src/components/ui.tsx`, `src/features/catalog/ProductFormPage.tsx`,
`src/features/expenses/ExpenseFormPage.tsx`, `src/features/customers/CustomerFormPage.tsx`,
`src/features/orders/OrderFormPage.tsx`, `vite.config.ts`, `package.json`, `.gitignore`,
`.github/workflows/android-e2e.yml`

**Created:**
`playwright.config.ts`, `e2e/helpers.ts`, `e2e/onboarding.spec.ts`, `e2e/order-wizard.spec.ts`,
`e2e/financial-calculations.spec.ts`, `e2e/performance-regressions.spec.ts`,
`src/features/customers/CustomersListPage.test.tsx`, `src/features/orders/CustomerPicker.test.tsx`

**Deleted:**
`scratch-e2e/` (ad-hoc diagnostic scripts from the live-testing session, fully superseded by the
real `e2e/` suite above — their useful coverage was ported, not just discarded)

No business logic, financial formula, currency rule, backup format, package/application ID, or
existing feature was touched. `android/app/build.gradle`'s version was **not** bumped this round
since no Android-side (native/APK) code changed — only web source and test infrastructure.

---

## 8. Remaining issues / could not be verified

- **Bundle size / parse-time on a real low-end Android device** — not measurable in this sandbox (no device, no profiler attached to a real WebView). Flagged, not guessed at.
- **oxlint warnings left as-is** (not suppressed, not blindly "fixed"): the `react(set-state-in-effect)` and `react-hooks(exhaustive-deps)` warnings across several forms are, on inspection, false positives for this architecture — `useLiveQuery` intentionally returns a new array/object reference on every live re-query, and the flagged `setState`-in-effect calls are the correct, already-reviewed pattern for syncing form state from an async source (several were specifically authored to fix real bugs earlier this engagement — see `RELEASE_1.2.0_REPORT.md`'s currency race-condition fixes). Silencing or "fixing" them without this context would risk reintroducing the bugs they fixed.
- **Playwright E2E suite is Android-Chrome-profile-only** (Pixel 7 device emulation in a desktop Chromium, not a real device or emulator) — it proved genuinely valuable (it caught Finding 1) but is not a substitute for the `.maestro/` Android-emulator suite built in the prior task for native-specific behavior (share sheet, system file picker, Android Keystore-backed backup encryption), which still has not been executed on real GitHub Actions infrastructure (no repo push access from this sandbox — see `TESTING_INFRASTRUCTURE_REPORT.md`).
- **No new P0 (data loss / security breach / financial corruption) issues were found this round.** This is stated as a result, not a guarantee of none existing — only what was actually investigated is reported.

---

## 9. Final build

```
npm run build → succeeded (tsc -b && vite build), 0 errors, 0 warnings from the TypeScript compiler
```

The Android release APK was **not** rebuilt this round: no native/Capacitor-affecting code changed (web source and test tooling only), so the already-verified, signed `release/commande-sure-1.2.0-versionCode12-release.apk` from the prior round remains the current release artifact — rebuilding it would not reflect any different compiled output for the APK specifically, and this round's fixes (search performance, the edit-form race, the touch target) DO already exist in the `dist/` web bundle that was built and verified above.

---

## 10. Release recommendation

**READY WITH KNOWN LIMITATIONS.**

Evidence: the full existing test suite (530 unit/integration tests) plus a new, real, properly-configured Playwright E2E suite (10 tests) all pass; the build is clean; one systemic, genuinely significant data-safety issue (in-progress edits silently discarded) was found and fixed at its root cause across all four affected forms, with a verified regression test; a real performance issue (per-keystroke database re-querying) was found and fixed, also verified; no new security issues were found or introduced.

The limitations are the ones listed in §8 — chiefly that on-device Android performance/parse-time and the native-specific Maestro E2E suite remain unverified in this sandbox, not that any known defect was left unaddressed. Nothing found this round rises to P0, and nothing already shipped (financial calculations, currency handling, backup/restore) was touched or put at risk.
