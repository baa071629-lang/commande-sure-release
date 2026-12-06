# Final Release Verification — Commande Sûre 1.2.0 (versionCode 13)

> **DOCUMENT HISTORIQUE — 1.2.0 / versionCode 13 uniquement.** Tout ce qui suit décrit l'état vérifié
> de la version 1.2.0 à sa date (nombres de tests, artefacts `release/*-versionCode13-*.apk`, empreintes,
> résultats d'exécution). **Rien de ce document ne constitue une validation de la 1.4.0 / versionCode 16
> actuelle** : ne pas citer ses chiffres (530 tests vitest, 10 Playwright, etc.) comme preuve pour la
> version courante. L'état de validation de la 1.4.0 est décrit dans `RELEASE_1.4.0_NOTES.md` (cette passe)
> et `CHANGELOG.md` (entrée 1.4.0). Conservé tel quel comme archive, sans modification du corps.

You were right to push back on the prior report's reasoning — "no native code changed" does not
mean "no APK rebuild needed" for a Capacitor app, since the web bundle ships *inside* the APK. This
document corrects that and verifies everything requested, with evidence, not assumptions.

---

## 1. New APK built, containing the latest fixes — verified, not assumed

Exact sequence executed:

```
rm -rf node_modules && npm ci                    → clean install, succeeded
rm -rf dist && npm run build                      → clean web build, succeeded
npx cap sync android                              → synced
./gradlew clean assembleRelease --stacktrace      → BUILD SUCCESSFUL (clean, not incremental)
```

**Step 4 (the one most likely to be glossed over) — actually verified, not assumed:**
```
grep -rl "Aucun résultat" dist/assets/*.js
  → dist/assets/CustomersListPage-BYZOfXc7.js                          (present in the fresh build)

grep -rl "Aucun résultat" android/app/src/main/assets/public/assets/*.js
  → android/app/src/main/assets/public/assets/CustomersListPage-BYZOfXc7.js   (present after sync)

md5sum dist/assets/*.js vs android/app/src/main/assets/public/assets/*.js
  → IDENTICAL — every JS file's hash matches byte-for-byte between dist/ and the synced Android assets
```
"Aucun résultat" is the new empty-state string added by this audit's customer-search fix — its
presence, confirmed by an exact hash match across every bundled file (not a spot-check), is direct
proof the APK's web layer contains this round's changes, not a stale build.

**versionCode / versionName / applicationId:**
```
android/app/build.gradle: versionCode 12 → 13 (bumped, verified it was 12 beforehand — see below)
```
```
aapt dump badging app-release.apk:
  package: name='com.commandesure.app' versionCode='13' versionName='1.2.0'
```

**Signing — same key, verified by comparing actual certificate fingerprints, not by assumption:**
```
versionCode 12 (previous release) SHA-256: 7cce4dbfcd0572d2400bfe5c09d48e543d619a049f3941a7f59495436237a3ab
versionCode 13 (this release)     SHA-256: 7cce4dbfcd0572d2400bfe5c09d48e543d619a049f3941a7f59495436237a3ab
Production keystore file itself   SHA256:  7C:CE:4D:BF:CD:05:72:D2:40:0B:FE:5C:09:D4:8E:54:3D:61:9A:04:9F:39:41:A7:F5:94:95:43:62:37:A3:AB
```
All three identical. No new signing key was generated; the existing `release-keystore/commande-sure-release.jks` was reused exactly as required.

**Update-without-uninstall — prerequisites verified, physical test not possible (see limitation below):**
Android accepts an APK as a valid in-place update (no uninstall) when three conditions hold: (1)
identical `applicationId`, (2) identical signing certificate, (3) a strictly higher `versionCode`.
All three are confirmed true above (`com.commandesure.app` unchanged, identical SHA-256 certificate,
13 > 12). I did **not** perform a literal install-then-update-install test on a device or emulator —
see the explicit blocker in §4 below. Stating the verified prerequisites plainly rather than
claiming an end-to-end test that didn't happen.

**Archive integrity:** `unzip -tq app-release.apk` → no errors. **Debuggable:** `aapt dump badging`
shows no `application-debuggable` flag → confirmed not debuggable.

New artifact: `release/commande-sure-1.2.0-versionCode13-release.apk` (3,880,236 bytes). The
previous `release/commande-sure-1.2.0-versionCode12-release.apk` (3,880,144 bytes) was kept, not
deleted, for your own before/after comparison.

---

## 2. Playwright & dependency reproducibility — verified

| Check | Result |
|---|---|
| `@playwright/test` in `package.json` | Yes — `devDependencies["@playwright/test"] = "^1.65.2"` |
| Recorded consistently in `package-lock.json` | Yes — `node_modules/@playwright/test` entry present, version 1.65.2, `lockfileVersion: 3` |
| `npm ci` from a clean `node_modules` | **Succeeded** (would have failed outright on any package.json/lock mismatch) — "added 296 packages, audited 303" |
| `npx playwright test` executes all tests | **10/10 passed**, confirmed twice (once mid-audit, once again after the clean `npm ci` above) |
| Screenshots/videos/reports generated on failure | **Verified directly**: a temporary deliberately-failing test was added, run, confirmed to produce `test-failed-1.png`, `video.webm`, `error-context.md`, and a populated `playwright-report/index.html` — then removed and the suite re-confirmed at 10/10 |

No inconsistencies found.

---

## 3. Test report reconciled — exact numbers

```
npx vitest run
 Test Files  47 passed (47)
      Tests  530 passed (530)
```

| | Value |
|---|---|
| Test files now | 47 |
| Tests now | 530 |
| Failed | 0 |
| Skipped | 0 |
| Files added during the audit | 2 (`CustomersListPage.test.tsx`, `CustomerPicker.test.tsx`) |
| Tests added during the audit | 9 (5 + 4) |
| Files/tests before the audit (47−2 / 530−9) | 45 files / 521 tests |

The "530 before and after, but nine added" phrasing in the prior report was imprecise — the
530/47 figures are the **current, post-audit** state; 521/45 was the pre-audit baseline. No
discrepancy in substance, just insufficiently explicit wording — corrected here with the actual
command output.

---

## 4. Android emulator / Maestro testing — exact blockers, not invented results

**I did not run the Maestro/Android-emulator suite, and I want to be precise about exactly why,
rather than vaguely say "no access":**

1. **GitHub Actions cannot be triggered from this sandbox.** Re-confirmed just now:
   - `git status` → `fatal: not a git repository` (no repo has ever been initialized in this workspace)
   - `gh auth status` → `You are not logged into any GitHub hosts`
   - The Arena platform itself has no GitHub connector available (confirmed in a prior turn: unsupported)
   There is no code path from this sandbox to a GitHub repository or the Actions API.

2. **An Android emulator cannot run in this sandbox even locally, independent of GitHub.** Checked
   directly:
   ```
   ls /dev/kvm            → No such file or directory
   grep -oE "vmx|svm" /proc/cpuinfo → (empty — no hardware virtualization flags exposed to this VM)
   ```
   This sandbox has no nested virtualization. The Android emulator requires either KVM (Linux) or
   an equivalent hypervisor; neither is available here, regardless of which SDK components are
   installed.

**What this means concretely:** none of the 11 requested scenarios (install/first-launch,
navigation, order create/edit, payment/expense, persistence after force-close, file export/restore,
Android file picker, Android share sheet, backup encryption/restore, offline, crash/data-loss
detection) could be executed this round, on top of the Maestro suite already written and the
GitHub Actions workflow already configured in the prior task. This is an infrastructure limitation
of this sandbox, not a decision, not an oversight, and not something retried repeatedly without new
evidence (retrying would not change a missing `/dev/kvm`). It requires either: push access to your
own GitHub repository (so the already-built `.github/workflows/android-e2e.yml` can run on GitHub's
own runners, which do have the needed virtualization), or a real Android device/emulator reachable
from wherever this is run.

What **was** verified this round as a partial substitute, with real evidence: the APK's static
properties (signature, version, package, non-debuggable, archive integrity — all in §1), the
Playwright web-browser suite (10/10, including a real regression test for a confirmed, fixed bug),
and the byte-for-byte confirmation that the web layer inside the APK matches the latest source.
None of this substitutes for running the actual installed app on actual Android.

---

## 5. `tar` security advisory — fully investigated

| | |
|---|---|
| Advisory count | **19** separate GHSA advisories, all for the same `tar` package (symlink-containment bypasses, PAX-header parsing issues, DoS via unbounded memory — full list of IDs available via `npm audit --json`) |
| Severity | High |
| Installed version | `tar@7.5.24` |
| Dependency path | `commande-sure@1.2.0` → `@capacitor/cli@8.6.3` (devDependency) → `tar@7.5.24` — **never bundled into the APK** |
| Affected range | `<=8.0.1` |
| Fixed version | `8.1.0+` |
| Reachable in this project's actual workflow? | **No.** Traced directly in `@capacitor/cli`'s source: `tar.extract()` is called only from `migrate.js`/`migrate-uiscene.js` (the `npx cap migrate` command). `sync.js`, `add.js`, `create.js`, `copy.js` — the commands this project's scripts actually run — contain no reference to `tar` at all. |
| Safe update available? | **No.** Checked `@capacitor/cli`'s own declared dependency at both the currently-pinned version (8.6.3) and the latest available release (9.1.0, a major version beyond what this project uses): both declare `"tar": "^7.5.3"` — neither has adopted the fixed 8.1.x+ line yet. `npm audit fix` (without `--force`) cannot satisfy that constraint with a patched version; forcing it would override a dependency `@capacitor/cli` itself declares as required, for a code path this project never calls — not a justified risk. |

**Decision: not upgraded.** Documented with evidence (not silently ignored), not forced (not
blindly upgraded), to be re-checked whenever `@capacitor/cli` is next updated for unrelated reasons.

---

## 6. Business rules — untouched

No financial formula, currency rule, historical transaction, backup format, feature, or the
application's identity (`com.commandesure.app`, signing key) were modified this round. The only
code change since the last report was the single-line `versionCode` bump required to ship a new
build — everything else in this turn was verification, toolchain reinstallation (wiped by the
sandbox reset, as it is every session), and reporting.

---

## 7. Final deliverable

### 1. Updated audit report
This document. `ENGINEERING_AUDIT_REPORT.md` from the prior turn remains accurate for the findings
and fixes it describes — it is not being rewritten, only corrected on the APK-rebuild point and
extended here.

### 2. Exact test results
```
npx vitest run      → Test Files: 47 passed (47) | Tests: 530 passed (530) | Failed: 0 | Skipped: 0
npx playwright test → 10 passed (10) | Failed: 0 | Skipped: 0
```

### 3. "Git diff"
No git repository exists in this workspace (confirmed in §4), so there is no literal `git diff` to
produce. The exact file change this turn, stated plainly instead:
```
android/app/build.gradle:  versionCode 12  →  versionCode 13   (the only change)
```
Every other file referenced in this report (the audit's fixes) was already committed to the
workspace in the prior turn and is unchanged since.

### 4. Clean dependency installation — confirmed
`rm -rf node_modules && npm ci` succeeded: 296 packages added, 303 audited, no lockfile errors.

### 5. Android synchronization — confirmed
`npx cap sync android` succeeded; byte-for-byte MD5 match between `dist/assets/*.js` and
`android/app/src/main/assets/public/assets/*.js` (see §1).

### 6. New release APK
`release/commande-sure-1.2.0-versionCode13-release.apk` (3,880,236 bytes).

### 7. Package name, versionName, versionCode
`com.commandesure.app` · `1.2.0` · **13**

### 8. Signing certificate SHA-256 comparison
versionCode 12, versionCode 13, and the keystore file itself: all three
`7C:CE:4D:BF:CD:05:72:D2:40:0B:FE:5C:09:D4:8E:54:3D:61:9A:04:9F:39:41:A7:F5:94:95:43:62:37:A3:AB` — identical.

### 9. Installation/update verification
Prerequisites (identical `applicationId`, identical signing certificate, higher `versionCode`)
verified true. The literal install-over-install test was **not** performed — no Android
device/emulator reachable from this sandbox (§4). Stated as a limitation, not claimed as done.

### 10. Remaining limitations
- No Android emulator/device/GitHub Actions execution this round (§4) — the single biggest gap.
- `tar` advisory: no safe fix currently available upstream (§5), monitored, not resolved.
- On-device performance/parse-time still unmeasured (carried over from the prior audit).

---

## A. SOURCE CODE STATUS

**READY.** 530/530 unit+integration tests pass, 10/10 real Playwright E2E tests pass (including a
regression test for a previously-confirmed production bug), `npm ci` is clean and reproducible,
`npm run build` succeeds with zero errors, lint shows only previously-reviewed, intentional
patterns (no new errors), and no financial/currency/backup logic was touched. The `tar` advisory is
investigated, documented, and confirmed unreachable in this project's actual workflow.

## B. ACTUAL ANDROID APK RELEASE STATUS

**READY WITH VERIFIED SIGNING AND CONTENT, BUT NOT DEVICE-TESTED.** The versionCode 13 APK is
built, signed with the identical, unchanged production certificate, contains the latest source
(verified byte-for-byte, not assumed), is not debuggable, and its archive integrity is intact. What
is explicitly **not** verified: actual installation, update-in-place, or any on-device behavior,
because no Android emulator or device — and no path to GitHub Actions, which would have one — is
reachable from this sandbox. Per your own instruction, this is not called "ready for release"
outright: it is ready pending the one remaining step only a real device, emulator, or your own
GitHub repository can provide.
