#!/usr/bin/env bash
# Installs everything needed to build the Android APK on a fresh machine/sandbox:
# OpenJDK 21 (Temurin) + Android command-line tools, platform 36, build-tools 36.
# Keep these in sync with compileSdkVersion/targetSdkVersion in android/variables.gradle.
# Re-run this whenever the toolchain is missing (e.g. after a sandbox reset).
set -euo pipefail

JDK_DIR="$HOME/jdk21"
SDK_DIR="$HOME/android-sdk"

if [ ! -x "$JDK_DIR/bin/java" ]; then
  echo "Installing OpenJDK 21 (Temurin)..."
  curl -sL -o /tmp/temurin21.tar.gz \
    "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.5%2B11/OpenJDK21U-jdk_x64_linux_hotspot_21.0.5_11.tar.gz"
  mkdir -p "$JDK_DIR"
  tar xzf /tmp/temurin21.tar.gz -C "$JDK_DIR" --strip-components=1
  rm /tmp/temurin21.tar.gz
fi

if [ ! -x "$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" ]; then
  echo "Installing Android command-line tools..."
  mkdir -p "$SDK_DIR/cmdline-tools"
  curl -sL -o /tmp/cmdline-tools.zip \
    "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip"
  unzip -q /tmp/cmdline-tools.zip -d "$SDK_DIR/cmdline-tools-extract"
  mkdir -p "$SDK_DIR/cmdline-tools/latest"
  mv "$SDK_DIR/cmdline-tools-extract/cmdline-tools/"* "$SDK_DIR/cmdline-tools/latest/"
  rm -rf "$SDK_DIR/cmdline-tools-extract" /tmp/cmdline-tools.zip
fi

export JAVA_HOME="$JDK_DIR"
export ANDROID_HOME="$SDK_DIR"

yes | "$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" --licenses --sdk_root="$SDK_DIR" >/dev/null 2>&1 || true
"$SDK_DIR/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK_DIR" \
  "platform-tools" "platforms;android-36" "build-tools;36.0.0"

echo "Android toolchain ready: JAVA_HOME=$JDK_DIR  ANDROID_HOME=$SDK_DIR"
