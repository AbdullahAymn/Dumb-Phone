# 06 — Security, OWASP Mobile Top 10 (2024) & Phone-Safety Guarantees

This document defines the mandatory safety invariants, OWASP Mobile Top 10 / MASVS controls, and secrets policy enforced across `Dumb-Phone`.

---

## 1. Phone-Safety ("No Hurt for the Phone") Engineering Invariants

Because `Dumb-Phone` replaces Android's Home Screen (`ROLE_HOME`) and uses `AccessibilityService`, `NotificationListenerService`, and `SYSTEM_ALERT_WINDOW`, a bug in a naive blocker could lock the user out of calls, cause boot/redirect loops, drain battery, or swallow urgent OTP codes. Seven hard invariants prevent every failure mode:

### 1. Immutable Critical System Allowlist
The following packages can **never** be guarded, blocked, restricted, or hidden — enforced identically in both TypeScript (`src/engine/safetyAllowlist.ts`) and Kotlin (`SafetyAllowlist.kt`):
- Emergency & Telephony: `com.android.dialer`, `com.google.android.dialer`, `com.samsung.android.dialer`, `com.android.incallui`, `com.android.phone`, `com.android.server.telecom`, `com.android.emergency`
- System Settings & Permissions: `com.android.settings`, `com.google.android.permissioncontroller`, `com.android.permissioncontroller`, `com.google.android.packageinstaller`, `com.android.packageinstaller`, `com.android.systemui`
- Self Protection: `com.abdullahaymn.dumbphone`

### 2. Crash-Safe Root `SafeLauncherErrorBoundary`
If any React render or state error occurs inside the launcher UI, the root error boundary (`src/components/SafeLauncherErrorBoundary.tsx`) catches it immediately and renders a zero-dependency **Emergency Minimal Launcher** offering:
- **Open Phone Dialer** (native safe `tel:` / dialer intent)
- **Open Android Settings** (allows disabling permissions or switching Home)
- **Switch Default Launcher** (`ACTION_HOME_SETTINGS`)
- **Reset UI State & Recover**

### 3. Anti-Loop Redirect Circuit Breaker
`RedirectCircuitBreaker` caps automated `HARD_CLOSE` redirects at **maximum `3` redirects within `5,000ms`**. If an OEM window-event storm triggers rapid repeats, enforcement automatically pauses for **`10,000ms`** so the phone never freezes, flickers, loops, or overheats.

### 4. Zero Idle Battery & CPU Drain
- The `1Hz` session countdown coroutine executes **strictly** while `isScreenInteractive && !isKeyguardLocked && isGuardedForeground`.
- `accessibility_service_config.xml` sets `android:notificationTimeout="150"` to throttle high-frequency content events.
- Node inspection executes **only** on the configured video packages (`YouTube`, `Instagram`, `Facebook`).
- All timers and overlays cancel immediately on `ACTION_SCREEN_OFF`, `onInterrupt()`, and `onDestroy()`.

### 5. Non-Blocking Overlay Lifecycle (Zero Tapjacking)
- `FloatingTimerOverlay.kt` uses `FLAG_NOT_FOCUSABLE | FLAG_NOT_TOUCH_MODAL` on a compact pill — never a full-screen invisible touch interceptor.
- Window `addView`, `updateViewLayout`, and `removeViewImmediate` calls are wrapped in defensive `try/catch` guards to prevent `BadTokenException` or `IllegalArgumentException` crashes during rapid rotation or shutdown.

### 6. OTP, Call & Alarm Notification Preservation
- `NotificationShieldService.kt` **never** cancels or suppresses `CATEGORY_CALL`, `CATEGORY_ALARM`, `CATEGORY_SYSTEM`, ongoing foreground-service notifications, or any notification whose title/text matches 2FA / OTP / verification code patterns (`4–8` digits paired with verification keywords).
- The local silent digest is bounded as a ring buffer: **max `200` items**, **max `240` chars per preview**, and **auto-pruned after `7` days**.

### 7. Revocable Permissions Only
- Zero root access, zero `DevicePolicyManager` / Device Admin lock-in, zero `WRITE_SECURE_SETTINGS`, zero ADB modifications.
- The user can always uninstall the app or switch back to the stock launcher in standard Android Settings within 10 seconds.

---

## 2. OWASP Mobile Top 10 (2024) & MASVS Control Matrix

| Risk | OWASP Category | Concrete Control in `Dumb-Phone` |
| :--- | :--- | :--- |
| **M1** | Improper Credential Usage | 100% local-only app with zero API keys, zero hardcoded tokens, `.env*` & keystores ignored in `.gitignore`, automated secret scan in `npm run security:check`. |
| **M2** | Inadequate Supply Chain Security | Minimal pinned dependency surface, `package-lock.json` committed, `expo prebuild` driven reproducibly by checked-in `plugins/withDumbPhoneAndroid.js`. |
| **M3** | Insecure Authentication / Authorization | Local commitment controls protected by `MonotonicClockGuard` (`elapsedRealtime` + `BOOT_COUNT`), `24h` relaxation delay, and immutable system allowlist. |
| **M4** | Insufficient Input / Output Validation | Strict regex & enum validator (`src/engine/deepLinkValidator.ts`) for all `dumbphone://` deep links (`pkg`, `mode`, `reason`); package names validated against `^[a-zA-Z0-9._]{3,150}$`. |
| **M5** | Insecure Communication | Zero outbound network requests in app code; `android:usesCleartextTraffic="false"` enforced in `AndroidManifest.xml`; CI check rejects cleartext `http://` app endpoints. |
| **M6** | Inadequate Privacy Controls | Prominent Disclosures before requesting `AccessibilityService` and `NotificationListenerService`; `isPassword` nodes immediately skipped; 1-tap `Wipe All Local Data`; zero analytics/telemetry SDKs. |
| **M7** | Insufficient Binary Protections | Hermes bytecode compilation in release builds; `android:allowBackup="false"` prevents adb/cloud extraction of app state and notification digests. |
| **M8** | Security Misconfiguration | `android:exported="false"` enforced on `GuardAccessibilityService`, `NotificationShieldService`, and `BootReceiver`; explicit `BIND_*` permissions; `Context.MODE_PRIVATE` storage only. |
| **M9** | Insecure Data Storage | `SharedPreferences` opened strictly with `Context.MODE_PRIVATE`; notification previews capped and auto-pruned after `7` days; deterministic SHA-256 state integrity tag detects external tampering. |
| **M10** | Insufficient Cryptography | Uses `java.security.MessageDigest` (`SHA-256`) for state integrity tagging in Kotlin and safe non-secret hash verification — zero custom ciphers, zero MD5/SHA-1, zero static encryption keys in client code. |

---

## 3. Secrets Handling & Verification Gates

- **Never commit:** `.env`, `.env.local`, `*.jks`, `*.keystore`, `keystore.properties`, `google-services.json`, `GoogleService-Info.plist`, `service-account*.json`, `credentials.json`, `*.pem`, `*.p12`, `*.key`, `.eas/`, `local.properties`.
- **Release signing** must be provided only through EAS Secrets / CI environment variables at build time, never checked into Git.
- **Automated Gate (`npm run verify`):**
  1. `tsc --noEmit` — strict TypeScript check.
  2. `vitest run` — unit & integration tests covering rules engine, 7-day vacation bounds, monotonic clock, commitment lock, allowlist, circuit breaker, OTP preservation, deep-link validation, config plugin manifest output, and store flows.
  3. `node scripts/security-check.mjs` — verifies `.gitignore`, secret patterns, OWASP manifest flags, Kotlin `MODE_PRIVATE` / `isPassword` / `SafetyAllowlist` / `RedirectCircuitBreaker` invariants, and absence of cleartext `http://` URLs.
