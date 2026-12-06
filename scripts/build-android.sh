#!/usr/bin/env bash
# Builds the Commande Sûre Android debug APK end-to-end: web build -> Capacitor sync -> Gradle assembleDebug.
# Usage: ./scripts/build-android.sh
set -euo pipefail

cd "$(dirname "$0")/.."

export JAVA_HOME="${JAVA_HOME:-$HOME/jdk21}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"

npm install
npm run build
npx cap sync android

cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties
./gradlew assembleDebug --no-daemon

cd ..
mkdir -p build-output
cp android/app/build/outputs/apk/debug/app-debug.apk build-output/commande-sure-debug.apk
echo "APK ready at build-output/commande-sure-debug.apk"
