# Maestro E2E flows — Commande Sûre

## Running locally

```bash
curl -fsSL "https://get.maestro.mobile.dev" | bash   # once, if not already installed
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
maestro test .maestro/flows                           # all flows
maestro test .maestro/flows --include-tags=smoke       # fast subset only
```

## Test data policy — never touches real data

Every flow starts with `launchApp: { clearState: true }`, which wipes the app's storage before
the flow runs (the equivalent of a fresh install). Combined with the fact that CI always runs
against a brand-new, disposable emulator AVD created from scratch, **there is no real user data
anywhere this suite can reach** — every flow creates its own throwaway customers/orders/products
("Awa Diop", "Moussa Fall", "Sac à main"...) and nothing it does can affect a real seller's device.
Running these flows against a real device with real business data would be inappropriate and is
not what this suite is for — use a fresh emulator or a disposable test device only.

## Fixed test country (Sénégal / XOF)

`common/onboard.yaml` always selects Sénégal during onboarding, so every flow's currency is XOF
(zero decimal digits, displayed as "FCFA" — see `src/domain/money.ts`). This keeps every monetary
assertion in every flow predictable and comparable; it is not a claim that other countries work
identically (see "Known gaps" below).

## Layout

- `flows/` — one file per user journey, each independently runnable (`clearState: true` at the
  top of every one — no flow depends on another flow having run first).
- `common/` — shared sub-flows (`runFlow:`), e.g. the onboarding step every flow needs, and a
  reusable "create one order" precondition for flows whose actual subject is something else
  (payments, statistics...). **Not** picked up by `maestro test .maestro/flows` itself, since it's
  a sibling directory, not nested inside `flows/`.

## Tags

- `smoke` — the fastest, most fundamental flows (does the app even launch and navigate). Intended
  for a quick check on every push.
- `regression` — the full, slower suite covering real user journeys end to end. Intended for the
  full CI run (see `.github/workflows/android-e2e.yml`).

## Signing: debug build, deliberately

The CI workflow builds and tests a **debug** APK, not the production-signed release one. This is
intentional, not an oversight:

- The production keystore (`release-keystore/commande-sure-release.jks`) and its passwords are a
  genuine business secret for a real, commercially distributed app — wiring them into a CI
  pipeline (even as GitHub encrypted secrets) is a real trust decision with real consequences if
  ever misconfigured, and was not something this task asked for or should decide unilaterally.
- Nothing about Maestro's UI-level testing needs the production signature — a debug build behaves
  identically for every flow here (same code, same resources, only the signing key differs).
- If you DO want the E2E suite to install and test the actual release APK, add
  `RELEASE_KEYSTORE_BASE64` / `RELEASE_KEYSTORE_PASSWORD` / `RELEASE_KEY_ALIAS` /
  `RELEASE_KEY_PASSWORD` as GitHub encrypted repository secrets, decode the keystore to
  `android/app/keystore.properties`'s expected path in a step before `assembleRelease`, and swap
  `assembleDebug`/`app-debug.apk` for `assembleRelease`/`app-release.apk` in the workflow. This was
  deliberately left out rather than guessed at.

## Known gaps — needs manual testing

Honestly, not everything the original request asked for can be automated reliably from a CI
emulator with the tools requested. These are called out explicitly rather than glossed over:

- **Manual backup export (password-protected JSON) and CSV/PDF export** hand off to Android's
  native share sheet (`src/lib/fileExport.ts`'s `Share.share()`) — a system UI outside this app,
  whose exact layout varies by device/OS version/installed apps. `13_error_handling_empty_states.yaml`
  covers the in-app password-mismatch validation only; actually completing a share and verifying
  the resulting file's content needs a manual pass or a dedicated native-UI-automation step beyond
  this task's scope.
- **Restoring from a manually-picked backup file** opens the OS file picker (`<input type="file">`
  on Android), also a system UI this suite does not drive. `10_backup_restore.yaml` instead
  exercises the fully in-app **automatic** local backup (create now → simulate data loss →
  restore), which is the one backup path that never leaves this app's own UI.
- **CORRECTION (found by actually running the app, not just reading the code):** a PIN is
  **mandatory** on first launch — `PinGate.tsx` forces `PinSetup` right after country selection,
  with no skip option. `common/onboard.yaml` now creates a fixed "1234" PIN as part of every flow.
  An earlier version of this doc incorrectly said PIN setup wasn't exercised by any flow; that was
  based on reading `PinGate`'s code in isolation without noticing `!settings.pinHash` is ALWAYS
  true right after `CountrySetup`, since nothing sets a PIN during country selection itself. PIN
  **re-entry** (the lock screen shown on a subsequent cold start) is still not covered — that would
  need a flow that restarts the app without `clearState`, which none of the current flows do.
- **CORRIGÉ — l'ancien bug "Suivant" de l'assistant de commande.** Une version antérieure de ce
  document décrivait comme CONFIRMÉ un bug où taper "Suivant" de l'étape Livraison vers l'étape Paiement
  soumettait la commande IMMÉDIATEMENT, en sautant l'écran Paiement (bouton `type="submit"` occupant la même
  position que "Suivant"). **Ce bug est corrigé dans le code livré** : chaque bouton de l'assistant est
  désormais en `type="button"` et appelle `handleSubmit` directement
  (`src/features/orders/OrderFormPage.tsx`), sans aucun changement de type de bouton au même emplacement —
  et `e2e/order-wizard.spec.ts` (suite Playwright) le couvre par un test de régression. Les flows ci-dessus
  tapent "Suivant" normalement, comme un vrai utilisateur, et ne devraient plus échouer à cette étape pour
  cette raison. Rappel honnête : **aucun flow Maestro n'a été exécuté sur appareil/émulateur dans
  l'environnement de cette passe** (aucun émulateur disponible — voir `RELEASE_1.4.0_NOTES.md`), donc un
  verdict "tous les flows passent" ne peut pas être affirmé ici ; à exécuter via la CI
  (`.github/workflows/android-e2e.yml`).
- **Different countries/currencies** are not covered — only Sénégal/XOF is exercised (see above).
  A currency with decimals (e.g. a currency using 2 decimal digits) would need its own flow with
  different expected amount formatting.
- **Real on-device/on-emulator execution of any of this has NOT happened** — see the top-level
  report for why, and the exact steps to actually run it on GitHub's infrastructure.
