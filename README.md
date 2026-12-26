# Dumb-Phone

An **Anti-Brain-Rot Minimalist Android Launcher & Digital Friction Engine** built with **React Native + Expo SDK 52 (Prebuild / Expo Modules API + Kotlin)**.

---

## Download APK (GitHub Releases)

Download the latest signed Android APK directly from [**GitHub Releases**](https://github.com/AbdullahAymn/Dumb-Phone/releases) — no computer or build tools needed.

1. Tap `dumb-phone-v*.apk` on your Android phone (Android 7.0+ / API 24+).
2. Allow **Install unknown apps** if prompted by your browser or file manager.
3. Open **Dumb-Phone** and complete **Setup & Disclosures** (Default Home Launcher, Usage Access, Accessibility Service, Floating Timer Overlay, and optional Notification Listener).
4. *(Optional)* Verify integrity against the attached `.sha256` checksum file.

---

## Core Philosophy

`Dumb-Phone` replaces dopamine-driven home screens, icons, badges, and infinite feeds with a **pure `#000000` OLED text-only interface** (plus optional **E-Ink Paper `#F7F6F2`** mode) and an **autonomous Kotlin background enforcement engine**.

Instead of relying on willpower in the moment, it breaks compulsive doomscrolling loops through:
- **Zero visual triggers** — no app icons, no colorful notification dots, no widgets, no wallpaper noise.
- **Strict shared time budgets** — a tight daily base quota pooled across guarded social apps, resetting at **`04:00 AM`**.
- **Micro-burst overtime friction** — brief **`+3m`** extensions followed immediately by hard closure (`0s` grace) and mandatory **`20m`** cooldowns.
- **Advance-committed breaks** — planned relaxation must be booked at least **`48h`** ahead (up to **`7 days / 168h`**), eliminating impulsive loopholes.

---

## Key Features

### Launcher & Daily Awareness
- **Minimalist OLED / E-Ink Home Screen (`app/index.tsx`):**
  - Tabular monospace Clock, Date, Battery %, and live **Today's Screen Time** (`UsageStatsManager.queryEvents()` from the `04:00 AM` reset boundary) with a `2px` hairline progress bar.
  - Configurable **Daily Screen Time Warning** (default `2h 30m`): calm monochrome `<80%`, **Amber** warning at `80%–99%`, high-contrast alert banner + optional `5s` mindful pause on non-essential launches at `>=100%`.
  - **5–7 text-only Favorite essential apps** (guarded social media apps cannot be pinned to Favorites).
- **Instant Text App Drawer (`app/drawer.tsx`):**
  - Deterministic fixed-height **`FlatList`** (`getItemLayout`, `48dp` rows, **zero icon bitmaps** over the JS bridge).
  - Instant search with optional **Auto-Launch on 1 match**, Hide Apps, Rename Apps to neutral labels, and Android Work Profile `[W]` support.

### Social Media Guard & Brain-Rot Killers
- **Pooled Social Quota & Cooldown Engine:**
  - **`15-minute` shared daily base quota** across guarded apps (`Instagram`, `X`, `Facebook`, `TikTok`, `Snapchat`, `Threads`, `Reddit`, `Pinterest`, plus custom additions).
  - At `00:00`: instant `GLOBAL_ACTION_HOME` + Lock Interceptor (`0s` grace) + **mandatory `20-minute` cooldown** across every guarded app.
  - After cooldown expiry: **`+3-minute` overtime micro-bursts** (default cap: `3` bursts/day; optional uncapped mode with escalating `10s -> 20s -> 30s` gate), each followed immediately by another **`20-minute` mandatory cooldown**.
- **Mindful Breathing & Intent Gate (`app/gate.tsx`):**
  - Calm expanding monochrome breathing pause (`5s` base / `10s+` overtime) + 1-tap intent check (`Specific message`, `Work / task`, `Boredom / habit`).
  - **Friction Flip:** choosing **`Boredom / habit`** promotes **`Close & Return Home`** as the solid primary CTA.
- **Per-App Emergency Exception (`app/hub/exceptions.tsx`):**
  - Unlocks a **single** guarded app for **`15m`** active foreground time (within a `30m` max window), requiring an urgent reason confirmation.
  - Strictly rate-limited to **once every `72 hours` (3 days) per app**, enforced on the monotonic clock inside both JS and `GuardAccessibilityService.kt`.
- **Scheduled Break / Vacation Pass (`app/hub/vacation.tsx`):**
  - Multi-day breaks supported from **`1h` up to `7 days (168h)` max** (`6h`, `12h`, `1d`, `2d`, `3d`, `5d`, `7d`).
  - Must be **booked at least `48 hours` in advance** with a **`7-day` minimum gap** after the previous break ends.
  - Asymmetric editing: **Cancel** or **Shorten** (`-1d` / `-2h`) instantly; moving the start time earlier or extending duration is blocked.
- **Short-Form Video Blocker:** detects `YouTube Shorts`, `Instagram Reels`, and `Facebook Reels` view IDs inside `GuardAccessibilityService.kt` and triggers `GLOBAL_ACTION_BACK`, leaving long-form YouTube videos usable.
- **Floating Monochrome Micro-Timer Pill (`FloatingTimerOverlay.kt`):** edge-snapping native countdown pill (`● 02:41`) turning Amber (`<60s`) and Red (`<=15s`) while inside guarded apps.
- **Silent Notification Digest (`NotificationShieldService.kt` + `app/hub/digest.tsx`):** mutes guarded social pings into a quiet, bounded local text digest (`200` items max, `240` chars max, `7-day` auto-prune).
- **24-Hour Commitment Lock (`app/hub/settings.tsx`):** stricter rule edits apply in **`0s`**; any relaxation edit (raising quota, shortening cooldown, un-guarding an app, disabling blockers) enters a **`24-hour` pending queue** with 1-tap cancel.

---

## Phone-Safety ("No Hurt for the Phone") & OWASP Controls

Built to satisfy **OWASP Mobile Top 10 (2024) / MASVS** while guaranteeing your phone always remains usable:
- **Immutable Critical System Allowlist:** Phone, Dialer, Telecom, InCallUI, Emergency, Settings, Permission Controller, Package Installer, SystemUI, and `com.abdullahaymn.dumbphone` can **never** be guarded, blocked, or hidden (enforced identically in TypeScript and Kotlin).
- **Crash-Safe Root `SafeLauncherErrorBoundary`:** any uncaught UI error falls back to an Emergency Safe Mode with 1-tap **Open Phone Dialer**, **Open Android Settings**, **Switch Default Launcher**, and **Retry UI**.
- **Anti-Loop `RedirectCircuitBreaker`:** caps automated `HARD_CLOSE` redirects at `3` within `5,000ms`, pausing enforcement for `10,000ms` during OEM window-event storms so the phone never loops, freezes, or overheats.
- **OTP, Call & Alarm Preservation:** `NotificationShieldService.kt` never suppresses `CATEGORY_CALL`, `CATEGORY_ALARM`, `CATEGORY_SYSTEM`, ongoing notices, or **English & Arabic OTP/2FA codes** (`كود / تحقق / رمز` + digits).
- **Zero Idle Polling & Non-Blocking Overlay:** `1Hz` session coroutine runs only while the screen is interactive, unlocked, and a guarded app is visible (`notificationTimeout="150"`). Overlay uses `FLAG_NOT_FOCUSABLE | FLAG_NOT_TOUCH_MODAL` (zero tapjacking).
- **Android 14+ / OWASP Hardening:** `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, `android:exported="false"` on services/receivers, `ContextCompat.RECEIVER_NOT_EXPORTED`, `Context.MODE_PRIVATE` storage, `isPassword` nodes ignored, strict `dumbphone://` deep-link regex validation, SHA-256 state integrity tagging, zero telemetry, zero cleartext HTTP URLs, and 1-tap **Wipe All Local Data**.
- **Secrets Policy:** 100% local-only app with zero API keys or backend secrets. `.env*`, keystores, `google-services.json`, `local.properties`, and `/android` / `/ios` are blocked by [.gitignore](./.gitignore). See [.env.example](./.env.example) and [06-security-owasp-and-phone-safety.md](./docs/06-security-owasp-and-phone-safety.md).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **App Framework** | React Native `0.76.9` + **Expo SDK 52** (Custom Development Build / CNG) |
| **Language** | TypeScript (`strict: true`) + **Kotlin** (Android native enforcement) |
| **Navigation** | Expo Router (`app/`, 12 screens, validated `dumbphone://` deep links) |
| **Lists & Rendering** | Fixed-height `FlatList` (`getItemLayout`, `48dp`), Hermes JS bytecode |
| **State & Storage** | `zustand` + `@react-native-async-storage/async-storage` fallback + Android `Context.MODE_PRIVATE` `SharedPreferences` (SHA-256 tagged) |
| **Native Module** | Local Expo Module `modules/dumb-phone-native` (`expo-modules-core`, 10 Kotlin files) |
| **Config Plugin** | `plugins/withDumbPhoneAndroid.js` (`HOME` launcher, services, receiver, manifest hardening) |
| **Testing & Security** | `vitest` (`8` suites / `26` tests) + `scripts/security-check.mjs` (`26` checks) |

> **Note:** `Expo Go` is **not** used because Android home-screen replacement (`ROLE_HOME`), `UsageStatsManager`, `AccessibilityService`, and `NotificationListenerService` require custom native code via `npx expo prebuild`.

---

## Repository Structure

```text
Dumb-Phone/
├── app/                          # 12 Expo Router screens
│   ├── _layout.tsx               # Error boundary, theme & validated deep-link router
│   ├── index.tsx                 # Minimalist Home Screen (clock, screen time, favorites)
│   ├── drawer.tsx                # Instant text app drawer + auto-launch search
│   ├── gate.tsx                  # Mindful breathing & intent gate (Boredom CTA flip)
│   ├── lock.tsx                  # 20m cooldown, +3m overtime ready, 04:00 AM exhausted
│   ├── onboarding.tsx            # Permissions & Google Play Prominent Disclosures
│   └── hub/                      # Guard Hub routes
│       ├── index.tsx             # Overview & navigation
│       ├── exceptions.tsx        # Per-app 72h emergency exceptions
│       ├── vacation.tsx          # 48h+ advance breaks (multi-day, max 7d / 168h)
│       ├── digest.tsx            # Silent batched notification digest
│       ├── apps.tsx              # Guarded / hidden / protected system apps manager
│       └── settings.tsx          # Rules, 24h relaxation queue, theme & wipe data
├── src/
│   ├── engine/                   # Pure deterministic rules, allowlist, clock & SHA-256
│   ├── native/                   # Cross-platform DumbPhoneService bridge/fallback
│   ├── store/                    # Synced Zustand store (unified clockOffsetMs)
│   ├── theme/                    # OLED #000000 & E-Ink #F7F6F2 tokens
│   └── components/               # SafeLauncherErrorBoundary & minimal primitives
├── modules/dumb-phone-native/    # Local Kotlin Expo Native Module (10 Kotlin files)
├── plugins/withDumbPhoneAndroid.js # Custom Expo Android Config Plugin
├── scripts/security-check.mjs    # Automated secrets, OWASP & phone-safety audit
├── tests/                        # 8 Vitest unit/integration suites (26 tests)
├── docs/                         # PRD, rules, architecture, roadmap, design & security
├── .github/workflows/            # GitHub Actions APK build & GitHub Release CI/CD
├── Dockerfile / docker-compose.yml / .dockerignore
├── .env.example                  # Non-secret public build toggle template
├── .gitignore                    # Blocks secrets, keystores, and CNG artifacts
├── app.json / eas.json / package.json / tsconfig.json / vitest.config.ts
└── README.md
```

---

## Android Permissions Reference

| Permission | Purpose | Revocable? |
| :--- | :--- | :--- |
| `ROLE_HOME` (`HOME` + `DEFAULT`) | Set as text-only Default Launcher | Yes (Android Settings) |
| `QUERY_ALL_PACKAGES` | List installed personal & Work Profile apps | Yes |
| `PACKAGE_USAGE_STATS` | Calculate Today's Screen Time from `04:00 AM` | Yes |
| `BIND_ACCESSIBILITY_SERVICE` | Enforce quotas, cooldowns, and Shorts/Reels blocker (`isPassword` ignored) | Yes |
| `SYSTEM_ALERT_WINDOW` | Show compact non-blocking floating countdown pill | Yes |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | Batch guarded social notifications (calls, alarms, OTP preserved) | Yes |
| `RECEIVE_BOOT_COMPLETED` | Re-anchor monotonic clock across reboots/time edits | Yes |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Prevent OEM task killers from terminating active timers | Yes |

No root access, no Device Admin / MDM lock-in, and no `WRITE_SECURE_SETTINGS` are used.

---

## Quick Start, Verification & Android Build

```bash
# 1. Install dependencies
npm install

# 2. Run full verification gate: TypeScript + Vitest (26/26) + OWASP audit (28/28)
npm run verify

# Or run checks individually
npm run typecheck
npm test
npm run security:check

# 3. Generate native Android project & build on a connected device (requires JDK 17 + Android SDK)
npx expo prebuild --platform android
npx expo run:android

# 4. Or build a custom development APK in the cloud via EAS Build
eas build --platform android --profile development
```

---

## Docker & GitHub Actions APK Build

### Build with Docker (Any Host with Docker Desktop / BuildKit)

```bash
# Run TypeScript + Vitest + OWASP/Phone-Safety audit inside container
docker compose run --rm verify

# Build and export release APK + SHA-256 directly to ./dist
DOCKER_BUILDKIT=1 docker build --target artifact --output type=local,dest=./dist .

# Or build with persistent Gradle cache via Compose
docker compose run --rm apk-builder
```

### Automated GitHub Actions Build & GitHub Release

The workflow [`.github/workflows/build-and-release-apk.yml`](./.github/workflows/build-and-release-apk.yml) automatically runs `npm run verify`, `npx expo prebuild --platform android --no-install`, and `./gradlew assembleRelease` on `ubuntu-latest`:

- **Push to `master` / `main` or PR:** runs full verification and uploads `dumb-phone-apk` as a downloadable workflow artifact (retained 30 days).
- **Push a version tag (`v*`):** builds the APK, computes SHA-256, and publishes a downloadable [**GitHub Release**](https://github.com/AbdullahAymn/Dumb-Phone/releases).
  ```bash
  git tag -a v0.2.0 -m "Dumb-Phone v0.2.0"
  git push origin v0.2.0
  ```
- **Manual run (`workflow_dispatch`):** trigger from the **Actions** tab with `create_release` and `release_tag` inputs.
- **Optional Production Signing (GitHub Secrets — OWASP M1):** set `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in repository secrets to re-sign release APKs with your own release keystore (temporary keystore files are wiped in an `if: always()` cleanup step).

> **Verification Status:** `tsc --noEmit` (`0` errors), `vitest run` (`8/8` suites, `26/26` tests), `scripts/security-check.mjs` (`28/28` checks, `0` secrets), `npx expo prebuild --platform android --no-install` (manifest & XML verified), and `npx expo export --platform android` (Hermes `.hbc` bundle) all pass.

---

## Documentation Index

1. [Product Requirements Document (PRD)](./docs/01-product-requirements.md) — Goals, non-goals, home screen, app drawer, guarded categories, exceptions, and brain-rot killing suite.
2. [Rules & State Machine Specification](./docs/02-rules-and-state-machine.md) — Exact quota math, state transitions (Mermaid diagram), `72h` exceptions, `48h+` / max `7d` vacation booking, and anti-tamper logic.
3. [Technical Architecture Blueprint](./docs/03-technical-architecture.md) — Expo Prebuild + Kotlin module architecture, native services, Expo Config Plugin, battery/performance strategy, and Google Play compliance.
4. [Roadmap & Implementation Phases](./docs/04-roadmap-and-phases.md) — Completed phases 0–1 and build phases A–D with default tunable parameters.
5. [UI/UX Design System & Screen Specifications](./docs/05-ui-ux-design-system.md) — OLED `#000000` & E-Ink color tokens, tabular typography, motion/haptics, and 8-screen wireframes.
6. [Interactive UI/UX Prototype](./docs/design-prototype.html) — Self-contained clickable 8-screen studio covering every edge state.
7. [Security, OWASP Mobile Top 10 & Phone-Safety Guarantees](./docs/06-security-owasp-and-phone-safety.md) — Crash-safe launcher invariants, immutable allowlist, circuit breaker, OTP preservation, secrets policy, and OWASP M1–M10 matrix.

---

## Project Status

- **Phase 0 & 1:** Product specs, state machine, architecture, design system & interactive prototype *(Complete)*
- **Phase A:** Expo SDK 52 bootstrap, `.gitignore`, `.env.example`, Android Config Plugin & deterministic rules engine *(Complete)*
- **Phase B:** Local Kotlin Expo Native Module (`modules/dumb-phone-native`) & synced `useGuardStore` *(Complete)*
- **Phase C:** OLED / E-Ink UI, `SafeLauncherErrorBoundary`, and 12 Expo Router screens *(Complete)*
- **Phase D:** Full test suite (`26/26`), OWASP/Phone-Safety audit (`26/26`), prebuild manifest & Hermes bundle export verification *(Complete)*
- **Native Sync Hardening:** Unified JS↔Kotlin monotonic clock timeline, active `72h` exception ticking in `GuardAccessibilityService.kt`, and Android 14+ `RECEIVER_NOT_EXPORTED` compliance *(Complete)*
