# 03 — Technical Architecture Blueprint

## 1. Why React Native + Expo Prebuild (CNG) + Kotlin

`Dumb-Phone` uses **Expo Continuous Native Generation (Prebuild)** with a **Custom Development Build** and a **local Expo Native Module (`expo-modules-core`)** written in **Kotlin**.

### Why `Expo Go` Cannot Work
- `Expo Go` is a pre-built sandbox shell; it cannot declare `android.intent.category.HOME` (Default Launcher), bind an `AccessibilityService`, host a `NotificationListenerService`, draw `SYSTEM_ALERT_WINDOW` overlays, or query `UsageStatsManager`.

### Why Expo Prebuild + Local Kotlin Module Is Optimal
- **Full Expo Developer Experience:** TypeScript, Expo Router, fast UI iteration, OTA-compatible JS assets, automated native configuration via Config Plugins (no fragile manual edits lost after upgrades).
- **100% Autonomous Native Background Enforcement:** React Native handles **only** the UI, settings, search, digest, and configuration (~30–40% of technical complexity). All time-critical monitoring, auto-closing, floating timers, notification filtering, and clock-tamper checks live in **Kotlin Android services** with **zero dependence on the JavaScript thread being alive**.

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
    subgraph UI["React Native / Expo UI Layer (TypeScript)"]
        Home["Home Screen\n(Clock, Screen Time, Favorites)"]
        Drawer["Instant Text App Drawer\n(FlashList + Auto-Launch Search)"]
        Hub["Guard Hub & Settings\n(Quota, Exceptions, Vacation, Digest)"]
        LockUI["Lock / Gate / Cooldown Screens\n(Expo Router deep-links)"]
    end

    subgraph State["JS State & Bridge"]
        Zustand["Zustand Stores\n(UI snapshots, rules editor)"]
        MMKV["react-native-mmkv\n(Cached app list, theme, UI prefs)"]
        ExpoMod["Expo Modules API (JSI)\nDumbPhoneNativeModule"]
    end

    subgraph Shared["Shared Native Storage (Source of Truth)"]
        Prefs["Android SharedPreferences\n(Quotas, Cooldowns, Anchors, Pending Edits)"]
        SQLite["Local SQLite / Room DB\n(Notification Digest, Session History)"]
    end

    subgraph Native["Autonomous Android Kotlin Layer (modules/dumb-phone-native)"]
        Launcher["LauncherModule.kt\n(LauncherApps, RoleManager.ROLE_HOME)"]
        Usage["UsageStatsModule.kt\n(UsageStatsManager.queryEvents)"]
        A11y["GuardAccessibilityService.kt\n(Package + Reels/Shorts watcher,\nCoroutine ticker, GLOBAL_ACTION_HOME)"]
        Overlay["FloatingTimerOverlay.kt\n(WindowManager monochrome pill)"]
        Notif["NotificationShieldService.kt\n(NotificationListenerService)"]
        Clock["MonotonicClockGuard.kt\n& BootReceiver.kt"]
    end

    Home --> MMKV
    Drawer --> MMKV
    Home --> ExpoMod
    Drawer --> ExpoMod
    Hub --> Zustand
    Zustand --> ExpoMod
    LockUI --> ExpoMod

    ExpoMod <--> Launcher
    ExpoMod <--> Usage
    ExpoMod <--> Prefs
    ExpoMod <--> SQLite

    A11y <--> Prefs
    A11y --> Overlay
    A11y --> LockUI
    A11y --> Clock
    Notif <--> Prefs
    Notif --> SQLite
    Clock <--> Prefs
```

---

## 3. Native Components Breakdown (`modules/dumb-phone-native`)

### 1. `LauncherModule.kt`
- Enumerates launchable apps across personal **and** Work Profiles via `LauncherApps.getActivityList(...)`.
- Returns lightweight metadata only: `{ packageName, label, componentName, profileTag, isSystem }` — **zero Base64 icon bitmaps** over the bridge, eliminating GC stalls and memory bloat.
- Registers `LauncherApps.Callback` to push install/uninstall/update deltas to MMKV cache.
- Wraps `RoleManager.ROLE_HOME` check & prompt so users can set `Dumb-Phone` as their default launcher cleanly.
- Launches apps directly via `LauncherApps.startMainActivity(...)` or `startActivity`.

### 2. `UsageStatsModule.kt`
- Requests/checks `AppOpsManager.OPSTR_GET_USAGE_STATS`.
- Queries `UsageStatsManager.queryEvents(dayStartMs, nowMs)` starting from the **`04:00 AM` day boundary** to reconstruct exact foreground durations (`ACTIVITY_RESUMED` / `ACTIVITY_PAUSED` pairs) rather than relying on coarse bucketed `queryUsageStats()` totals.
- Exposes total Today's Screen Time + per-package breakdown to the Home Screen and Guard Hub.

### 3. `GuardAccessibilityService.kt`
- **Completely decoupled from JS Runtime.** Works reliably even if the React Native Activity is killed by Android memory pressure.
- Subscribes to:
  - `TYPE_WINDOW_STATE_CHANGED` — detects foreground package changes immediately.
  - `TYPE_WINDOW_CONTENT_CHANGED` — targeted inspection (only when `YouTube`, `Instagram`, or `Facebook` is active) to catch **Shorts / Reels** player view IDs / node descriptors from a local JSON rules file.
- Runs a lightweight Kotlin coroutine ticker **only while a guarded package is actively in foreground and screen is interactive** (`0%` polling when idle).
- Enforces:
  - Instant redirect to Lock Screen if in `MANDATORY_COOLDOWN` or `DAILY_EXHAUSTED`.
  - Launching `MINDFUL_GATE_BASE` / `OVERTIME_GATE` when entering a guarded app without an active pass.
  - `HARD_CLOSE`: `performGlobalAction(GLOBAL_ACTION_HOME)` + launching Lock Interceptor Activity (`dumbphone://lock?pkg=...&reason=cooldown`) the millisecond remaining time reaches `0`.
  - Short-form video blocking: `performGlobalAction(GLOBAL_ACTION_BACK)` + optional subtle toast.

### 4. `FloatingTimerOverlay.kt`
- Uses `WindowManager` with `TYPE_APPLICATION_OVERLAY` (`SYSTEM_ALERT_WINDOW`).
- Renders a tiny, pure monochrome pill (`02:41` / `14:59`) with `FLAG_NOT_FOCUSABLE | FLAG_LAYOUT_IN_SCREEN` so taps pass through smoothly everywhere else.
- Supports vertical/horizontal drag-to-snap along screen edges so it never obscures send/back buttons.
- Updated directly on Android's native main thread at `1Hz` while visible; removed immediately on exit or screen off.

### 5. `NotificationShieldService.kt`
- Extends `NotificationListenerService`.
- Checks incoming `StatusBarNotification.packageName` against `SharedPreferences` guarded list (and checks whether a Vacation Pass is active).
- Calls `cancelNotification(sbn.key)` for silenced social notifications and persists `{ id, packageName, title, text, postedAtMs }` into local SQLite for display inside the launcher's Silent Digest view.
- Enforces rolling retention (e.g., auto-prunes digest entries older than 7 days to keep storage tiny).

### 6. `MonotonicClockGuard.kt` & `BootReceiver.kt`
- Persists `ClockAnchor` (`wallTimeMs`, `elapsedRealtimeMs`, `bootCount`, `cumulativeElapsedMs`) in `SharedPreferences`.
- Listens to `ACTION_BOOT_COMPLETED`, `ACTION_SHUTDOWN`, `ACTION_TIME_CHANGED`, `ACTION_TIMEZONE_CHANGED`, `ACTION_SCREEN_OFF`, and `ACTION_USER_PRESENT`.
- Provides tamper-resistant elapsed time math to `GuardAccessibilityService`, `ExpoMod`, and UI screens.

---

## 4. Custom Expo Config Plugin (`plugins/withDumbPhoneAndroid.ts`)

Runs automatically during `npx expo prebuild` to keep native modifications reproducible and source-controlled:
- Adds `<category android:name="android.intent.category.HOME" />` and `<category android:name="android.intent.category.DEFAULT" />` to `.MainActivity`.
- Sets `android:launchMode="singleTask"`, `android:clearTaskOnLaunch="true"`, and `android:stateNotNeeded="true"` on `.MainActivity` (standard Android launcher flags for instant Home return).
- Declares deep-link scheme `dumbphone://` for Lock Interceptor & Gate routing.
- Declares required permissions:
  - `QUERY_ALL_PACKAGES`
  - `PACKAGE_USAGE_STATS` (`tools:ignore="ProtectedPermissions"`)
  - `SYSTEM_ALERT_WINDOW`
  - `RECEIVE_BOOT_COMPLETED`
  - `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`
- Registers `<service>` declarations for `GuardAccessibilityService` (with `BIND_ACCESSIBILITY_SERVICE`) and `NotificationShieldService` (with `BIND_NOTIFICATION_LISTENER_SERVICE`).
- Registers `<receiver>` declaration for `BootReceiver`.
- Generates `android/app/src/main/res/xml/accessibility_service_config.xml` with scoped event flags and `canRetrieveWindowContent="true"`.

---

## 5. Planned Folder Structure

```text
Dumb-Phone/
├── app/                          # Expo Router screens
│   ├── _layout.tsx               # Root OLED dark theme & router config
│   ├── index.tsx                 # Minimalist Home Screen (Clock, Screen Time, Favorites)
│   ├── drawer.tsx                # Instant Text App Drawer + Auto-Launch Search
│   ├── gate.tsx                  # Mindful Breathing & Intent Gate (5s / 10s)
│   ├── lock.tsx                  # Hard Lock / 20m Cooldown / +3m Overtime / 72h Exception
│   ├── hub/                      # Guard Hub (tabs/routes)
│   │   ├── index.tsx             # Quota overview & status summary
│   │   ├── vacation.tsx          # 48h+ Advance Scheduled Break booking
│   │   ├── exceptions.tsx        # Per-app 72h emergency exception status
│   │   ├── digest.tsx            # Silent social notification digest
│   │   ├── apps.tsx              # Guarded / Hidden / Renamed app manager
│   │   └── settings.tsx          # Quotas, daily warning limit & 24h pending edits
│   └── onboarding.tsx            # Step-by-step permissions & Role/A11y setup wizard
├── src/
│   ├── engine/                   # TS types, pure quota/vacation validators, rule diffing
│   ├── store/                    # Zustand stores synced with native SharedPreferences
│   ├── theme/                    # Pure OLED #000000 typography & monochrome tokens
│   └── components/               # Minimal text-only shared UI primitives
├── modules/
│   └── dumb-phone-native/        # Local Expo Native Module (Kotlin + TS API wrapper)
│       ├── expo-module.config.json
│       ├── index.ts
│       └── android/src/main/java/expo/modules/dumbphone/
│           ├── DumbPhoneNativeModule.kt
│           ├── LauncherModule.kt
│           ├── UsageStatsModule.kt
│           ├── GuardAccessibilityService.kt
│           ├── FloatingTimerOverlay.kt
│           ├── NotificationShieldService.kt
│           ├── MonotonicClockGuard.kt
│           └── BootReceiver.kt
├── plugins/
│   └── withDumbPhoneAndroid.ts   # Custom Expo Config Plugin
├── docs/                         # Planning, rules, architecture & roadmap docs
└── README.md
```

---

## 6. Performance, Battery & Google Play Compliance

### Home-Button Cold-Start & Resume Performance
- `android:launchMode="singleTask"` prevents duplicate React Activity creation.
- **Hermes** bytecode precompilation for sub-100ms JS startup.
- **Zero icons across bridge:** text-only app list cached synchronously in **MMKV** means the Home Screen and App Drawer paint immediately on frame 1 while background refreshes reconcile silently.
- **`@shopify/flash-list`** keeps scroll performance flat even with 200+ installed apps.

### Battery Efficiency
- **Pure `#000000` OLED** turns off pixels on OLED/AMOLED screens.
- **Zero background polling loops:** `GuardAccessibilityService` sleeps completely until Android pushes a window-change event.
- The `1Hz` countdown coroutine and floating overlay run **strictly** while a guarded social app is visible on an unlocked screen.
- **OEM Battery Kill Protection:** Onboarding includes an explicit flow for `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` plus vendor-specific deep links (Xiaomi MIUI/HyperOS, Samsung One UI, Oppo/OnePlus ColorOS) so aggressive task killers do not stop the guard service.

### Google Play Policy Compliance (If Published)
If distributing publicly on Google Play rather than sideloading for personal use, prepare for manual policy review:
1. **`QUERY_ALL_PACKAGES`:** Justified under the **Launcher & App Blocker** core-purpose exemption.
2. **`BIND_ACCESSIBILITY_SERVICE`:** Requires a crystal-clear in-app **Prominent Disclosure** modal *before* opening Android Accessibility Settings, explicitly stating what window events are inspected and confirming zero data leaves the device.
3. **Verification Video:** Google Play requires an unlisted YouTube walkthrough demonstrating every sensitive permission (`HOME`, `AccessibilityService`, `UsageStats`, `NotificationListener`) in action.
4. **Local-Only Privacy Posture:** Zero telemetry, zero ad SDKs, zero network transmission of app usage or notification content simplifies review substantially.
