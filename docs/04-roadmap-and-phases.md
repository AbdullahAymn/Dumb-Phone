# 04 — Roadmap & Implementation Phases

> **Status:** Phase 0 & Phase 1 complete. Engineering implementation is separated into **Phases A–D** with dedicated local Git commits, OWASP Mobile Top 10 checks, and phone-safety guarantees (see [06-security-owasp-and-phone-safety.md](./06-security-owasp-and-phone-safety.md)).

---

## Implementation Phases

### Separated Engineering Build Phases (Git Commits)
- **Phase A — Bootstrap, Config Plugin & Core Engine *(Complete)*:** `.gitignore`, `.env.example`, Expo SDK 52 config, `plugins/withDumbPhoneAndroid.js`, and deterministic TypeScript rules/safety engine (`src/engine/`).
- **Phase B — Local Kotlin Expo Module & Synced Store *(Complete)*:** `modules/dumb-phone-native` (`SafetyAllowlist`, `MonotonicClockGuard`, `GuardPreferences`, `LauncherHelper`, `UsageStatsHelper`, `FloatingTimerOverlay`, `GuardAccessibilityService`, `NotificationShieldService`, `BootReceiver`, `DumbPhoneNativeModule`) + cross-platform `DumbPhoneService` & `useGuardStore`.
- **Phase C — Zero-Dopamine OLED UI & Screens *(Complete)*:** `SafeLauncherErrorBoundary`, OLED/E-Ink tokens, Home Screen, Instant Text Drawer, Mindful Gate, Hard Lock / `+3m`, Guard Hub (72h Exceptions, 48h+ / max 7d Vacation, Silent Digest, Apps Manager, 24h Commitment Settings), and Prominent-Disclosure Onboarding.
- **Phase D — Full Test Suite, OWASP Audit & Prebuild Verification *(Complete)*:** `vitest` unit/integration suite (`8/8` files, `25/25` tests — including Arabic & English OTP preservation fix), `scripts/security-check.mjs` (`23/23` checks), `tsc --noEmit` (`0` errors), `expo prebuild --platform android --no-install` manifest verification, and `expo export --platform android` (`2.66 MB` Hermes `.hbc`, `942` modules).

### Phase 0: Repository Setup, Architecture & Product Specs *(Completed)*
- Switched project root to `A:\PROJs\Dumb-Phone`.
- Authored core documentation:
  - `README.md`
  - `docs/01-product-requirements.md`
  - `docs/02-rules-and-state-machine.md`
  - `docs/03-technical-architecture.md`
  - `docs/04-roadmap-and-phases.md`

### Phase 1: Initial UI/UX Design & Interactive Screen Mockups *(Complete — Awaiting Approval for Phase 2 Coding)*
Formal design spec saved in [05-ui-ux-design-system.md](./05-ui-ux-design-system.md) and interactive clickable prototype in [design-prototype.html](./design-prototype.html), covering every core screen and critical state before writing app code:
1. **Minimalist Home Screen** — Normal state (`< 80%`) vs. Approaching (`80–99%` Amber) vs. Daily Screen Time Exceeded warning banner (`>= 100%`).
2. **Instant Text App Drawer & Search** — Alphabetical plain-text list, guarded status text labels, live keyboard search filtering, and auto-launch indicator.
3. **Mindful Breathing & Intent Gate + Floating Micro-Timer Pill** — Calm `5s`/`10s` pre-launch pause, intent selector (*Specific Message / Work / Boredom*), and the monochrome floating pill (`02:41`) over a social app.
4. **Hard Lock / 20-Minute Mandatory Cooldown Screen & `+3 Min` Overtime Request Flow** — Active countdown view vs. post-cooldown `+3m` overtime micro-burst trigger.
5. **72-Hour Per-App Emergency Exception Modal** — Single-app unlock confirmation prompt and rolling `2d 14h` locked countdown state.
6. **Advance Vacation / Scheduled Break Booking Screen** — Calendar/date picker locked to `>= +48h`, duration bounds (`1h–7d`), `7-day` gap rule display, and active/upcoming break cancellation view.
7. **Guard Settings, Guarded Apps Selector & Silent Notification Digest** — Category management, Hide/Rename controls, `24h` pending relaxation queue banner, and quiet batched social notification inbox.

### Phase 2: Expo Bootstrap & Core Minimalist Launcher Implementation
- Initialize Expo (TypeScript + Expo Router + Hermes + FlashList + MMKV + Zustand) inside `A:\PROJs\Dumb-Phone`.
- Author `plugins/withDumbPhoneAndroid.ts` and scaffold `modules/dumb-phone-native`.
- Implement `LauncherModule.kt` and `UsageStatsModule.kt`.
- Build and verify on physical Android device via Custom Development Build (`npx expo prebuild` + `npx expo run:android`):
  - Default Home Launcher (`ROLE_HOME`), `singleTask` instant return.
  - Home Screen (Clock, Date, Battery %, live Today's Screen Time, Warning threshold, 5–7 Favorites banning social apps).
  - App Drawer (FlashList text-only, instant search, auto-launch on unique match, Hide/Rename, Work Profile tags).

### Phase 3: Native Kotlin Social Media Quota, `+3m` Burst & `20m` Cooldown Engine
- Implement `GuardAccessibilityService.kt` and `FloatingTimerOverlay.kt`.
- Share rules and state synchronously via Android `SharedPreferences` (zero JS bridge reliance in background).
- Implement `04:00 AM` day reset, `15m` pooled quota ticker, `HARD_CLOSE` (`GLOBAL_ACTION_HOME` + `dumbphone://lock`), `20m` mandatory cooldown, `+3m` overtime micro-bursts, and `5s`/`10s` Mindful Gate screen.
- Test background survival when app UI is swiped away from Recents.

### Phase 4: 72h Emergency Exceptions, 48h+ Vacation Scheduler & Anti-Cheat Guards
- Implement per-app `15m` Emergency Exception with `72h` rolling lockout per `packageName`.
- Implement Advance Vacation / Scheduled Break booking (`48h+` lead time, `1h–7 days (168h)` duration, `7-day` minimum gap, shorten/cancel allowed only).
- Implement `MonotonicClockGuard.kt` + `BootReceiver.kt` (immune to manual date/time tampering) and the **24-hour `PENDING_RELAXATION` queue** for any rule-weakening edits.

### Phase 5: Reels/Shorts Blocker, Notification Digest, Onboarding Wizard & Device Testing
- Add Short-Form Video detection (`YouTube Shorts`, `Instagram Reels`, `Facebook Reels`) inside `GuardAccessibilityService.kt` using an updatable JSON rule map.
- Implement `NotificationShieldService.kt` + SQLite digest store + quiet Digest inbox UI.
- Build step-by-step Onboarding & Permissions Wizard (Default Home, Usage Access, Accessibility + Prominent Disclosure, Overlay, Notification Listener, Battery Optimization exemption).
- Perform full real-world battery, latency, reboot, OEM task-killer, and clock-tamper verification on Android hardware.

---

## Default Configuration Parameters Table

All values below represent the locked baseline defaults in this plan. Confirm or adjust any value before starting **Phase 1 (UI Design)** or **Phase 2 (Implementation)**.

| Parameter | Default Value | Tunable? | Behavior Notes |
| :--- | :--- | :--- | :--- |
| **Daily Phone Screen Time Warning** | `2h 30m` (`150m`) | Yes | Amber at `80%` (`2h 00m`), Exceeded banner + optional 5s pause at `100%` |
| **Daily Reset Boundary** | `04:00 AM` | Yes | Prevents midnight double-quota binging |
| **Social Media Base Quota** | `15 minutes` / day | Yes | **Shared pool** across all Guarded Social Media apps |
| **Overtime Micro-Burst** | `+3 minutes` | Yes | Granted only after cooldown expires & `10s` gate passes |
| **Max Overtime Bursts / Day** | `3` bursts (`+9m` max) | Yes | Can be switched to **uncapped** with escalating `10s→20s→30s` gate |
| **Mandatory Cooldown** | `20 minutes` | Yes | Triggered after base `15m` AND after every `+3m` burst |
| **Base Mindful Gate Pause** | `5 seconds` | Yes | Shown before entering a guarded app with base quota remaining |
| **Overtime Mindful Gate Pause** | `10 seconds` | Yes | Shown before requesting a `+3m` overtime burst |
| **Emergency Exception Duration** | `15 minutes` active | Yes | Single `packageName` only (within `30m` max pass window) |
| **Emergency Exception Lockout** | `72 hours` (3 days) | Yes | Independent rolling timer per app |
| **Vacation Minimum Lead Time** | `48 hours` (2 days) | Yes | Option to tighten to `72 hours` (3 days) |
| **Vacation Duration Bounds** | `1h` min – `7 days (168h)` max | Yes | Supports hours or multi-day breaks; can shorten/cancel anytime; cannot pull earlier |
| **Gap Between Vacations** | `7 days` | Yes | Enforced after previous break's `endTime` |
| **Rule-Relaxation Delay** | `24 hours` | Yes | Tighter edits apply in `0s`; looser edits queue for `24h` |
| **Notification Digest Retention** | `7 days` | Yes | Local SQLite auto-prune |

---

## Pre-Design Confirmation Checkpoints

Before locking Phase 1 mockups and moving to coding, double-check these 4 choices:
1. **Shared `15m` pool** across all social apps *(recommended)* vs. per-app `15m` quota.
2. **Daily cap on `+3m` overtime bursts:** Cap at **`3` bursts/day** *(recommended)* vs. unlimited every `20m` with escalating friction gate.
3. **Vacation minimum lead time:** **`48 hours` (2 days)** *(recommended)* vs. **`72 hours` (3 days)**.
4. **Scope of v1 Brain-Rot Killers:** Include **Shorts/Reels blocker + Notification Digest** in v1 architecture *(recommended)* vs. deferring them to a post-MVP update.
