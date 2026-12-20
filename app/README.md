# My Dashboard — Android App (Option 2)

A lightweight **Kotlin WebView + Offline JSON Snapshot + Biometric App Lock** Android wrapper for `https://mydashboard-713.pages.dev` (permanent Cloudflare Pages URL — keeps working even if `mydashboard.co.in` expires).

## What's included
- **100% live website parity:** All 15 tools render directly from `https://mydashboard-713.pages.dev` inside WebView — no broken/guessed native layouts and no APK rebuild needed when you update the website.
- **Fingerprint / Face / System PIN Lock** (`AppLockManager.kt`):
  - Uses Android `BiometricPrompt` (`BIOMETRIC_STRONG | DEVICE_CREDENTIAL`).
  - Locks on cold launch and after 30 seconds in the background.
  - Toggleable ON/OFF from the Offline Snapshot screen.
  - `FLAG_SECURE` enabled to hide app previews in Recent Apps & block screenshots.
- **Offline JSON Snapshot Cache** (`OfflineCacheManager.kt` + `assets/offline/index.html`):
  - Auto-syncs JSON snapshots from `GET /api/sync?tool=<tool>` in the background (every 10 min while online & logged in) using your `milk_token` session cookie.
  - Covers all **12 syncable tools**: `notes`, `expenses`, `habits`, `cylinder`, `milk`, `newspaper`, `tuition`, `rent`, `subscriptions`, `vehicles`, `udhar`, `warranty`.
  - **Password Vault is strictly excluded** from offline JSON cache.
  - Cache is stored in private app storage (`allowBackup="false"`) and automatically wiped on logout or `401`.
  - Isolated JS bridge (`OfflineBridge`) is attached **only** to the bundled local offline viewer — never to remote web pages.
- **Native UX touches:** Pull-to-refresh, back-button history, external link handoff (`tel:`, `mailto:`, WhatsApp `wa.me`), and persistent cookies.

## Prerequisites to build the APK locally
Your PC already has the Android SDK at `C:\Users\ram-s\AppData\Local\Android\Sdk` (with `android-31..36` and `build-tools 34..36`).

Only **JDK 17** is missing from PATH. Install **Eclipse Temurin JDK 17** (or Android Studio):
```powershell
winget install EclipseAdoptium.Temurin.17.JDK
```
Then restart your terminal, or set `JAVA_HOME`, and open `app/` in Android Studio — or install Gradle 8.10+ to generate the wrapper and build:
```powershell
cd C:\Users\ram-s\Downloads\milk\mydashboard\app
gradle wrapper --gradle-version 8.10.2
.\gradlew assembleDebug
```
The APK will be generated at:
`app\android\build\outputs\apk\debug\android-debug.apk`

## Alternative: Cloud build (zero local JDK setup)
We can also add a GitHub Actions workflow (`.github/workflows/android-apk.yml`) so pushing changes to `app/` automatically builds and lets you download the ready-to-install `.apk` artifact from GitHub.
