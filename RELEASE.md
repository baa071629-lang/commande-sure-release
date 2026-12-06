# RELEASE.md — Commande Sûre (Android)

How to go from the debug APK (used during development) to a signed release build, and how versioning works.

## 1. debug vs release

- `./gradlew assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk`. `debuggable=true` (Android's default for the `debug` build type), unsigned-for-distribution (signed with the auto-generated debug key, which is **not** suitable for a store listing or for installs on a device that already has a release-signed copy).
- `./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`. `debuggable=false` (Android's default for the `release` build type — never overridden in this project), ProGuard rules applied (`minifyEnabled` is currently `false` — see note below), and **signed with your own release key** once you've set one up (step 2).

Without a release key configured, `assembleRelease` still runs (so the build never silently breaks), but produces an **unsigned** APK that Android refuses to install. Always run `assembleRelease` and check `app/build/outputs/apk/release/` for a signed APK before shipping anything.

## 2. Creating your release signing key (one time only)

```bash
keytool -genkeypair -v \
  -keystore /home/you/secure/commande-sure-release.jks \
  -alias commande-sure \
  -keyalg RSA -keysize 2048 -validity 10000
```

Run this with a path **outside** this git repository entirely (e.g. your own secure location, a password manager's attachment, or your organization's secrets vault) and keep the resulting `.jks` file and its passwords safe. **If you lose this key, you can never publish an update to the same app listing again** (Android requires every update to be signed with the same key as the original).

Then:

```bash
cp android/app/keystore.properties.example android/app/keystore.properties
```

Edit `android/app/keystore.properties` with the real absolute path to your `.jks` file and its passwords. This file is gitignored (`android/.gitignore`) — it must never be committed.

## 3. Building the signed release APK

```bash
cd android
JAVA_HOME=/path/to/jdk21 ANDROID_HOME=/path/to/android-sdk ./gradlew assembleRelease
```

Output: `android/app/build/outputs/apk/release/app-release.apk`, signed and ready to install or upload.

## 4. Versioning

`android/app/build.gradle`'s `defaultConfig`:

- `versionCode` — an integer that must **strictly increase** on every release you ship (Android uses it to detect "is this an update"). Bump it by 1 each time.
- `versionName` — the human-readable version shown to users (e.g. "1.1.0"). Follow semantic versioning: patch for bug fixes, minor for new features, major for breaking changes to data/behavior.

Update both together, and note the change in `CHANGELOG.md`.

## 5. Installing a release build over an existing installation

Android refuses to install an APK signed with a **different** key over an app already installed with another key — you'll see `INSTALL_FAILED_UPDATE_INCOMPATIBLE` (or similar). This is a deliberate Android security feature (it stops a malicious app from quietly replacing your data). Practical implications:

- If a device only ever had **debug** builds installed, and you now want to install a **release** build, you must uninstall the debug build first — this **deletes all local app data on that device** (orders, customers, backups aren't lost if the seller has an exported backup file; otherwise they are gone). Always export a backup before switching from a debug install to a release install on a real seller's device.
- Once a device has a **release** build installed, every future update must be signed with the **same** release key, or the same uninstall-data-loss problem applies again. This is exactly why step 2's key must never be lost.

## 6. What's NOT done automatically here

- `minifyEnabled` is `false` (no ProGuard/R8 code shrinking) — left off deliberately for this release to avoid the risk of silently breaking the WebView/Capacitor bridge under aggressive shrinking without a device to test the shrunk build against. Revisit once there's a way to test a minified release build on a real or emulated device.
- There is no automated CI pipeline producing signed releases in this repository — every release is built locally by whoever holds the signing key, following this document.
