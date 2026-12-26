# 02 — Rules & State Machine Specification

This document defines the exact deterministic math, state transitions, timestamps, and edge-case rules implemented by the Kotlin enforcement engine.

---

## 1. Day Boundary & Clock Semantics

- **Daily Reset Time (`DAY_RESET_HOUR`):** `04:00 AM` local time (default, configurable only toward stricter rules immediately; shifting to exploit a reset enters the `24h` relaxation delay).
  - *Rationale:* Prevents late-night binge loopholes where a user burns `15m` at `23:45` and immediately receives another `15m` at `00:00`.
- **Day Key Calculation:**
  ```text
  effectiveDayKey(nowLocal) =
    if nowLocal.hour < 4 then formatDate(nowLocal.date - 1 day)
    else formatDate(nowLocal.date)
  ```
- **Active Foreground Accounting:** Timers decrement **strictly** while a guarded package is in the foreground **and** the screen is interactive (`PowerManager.isInteractive == true` and keyguard is unlocked). Switching to Home, another non-guarded app, or locking the phone immediately pauses the session ticker (no wasted seconds).

---

## 2. Social Media Quota & Cooldown State Machine

All apps in the **Guarded Social Media** category share **one pooled daily base quota** so users cannot stack `15m × N apps`.

### Core Parameters (Defaults)
| Parameter | Constant | Value |
| :--- | :--- | :--- |
| Daily Shared Base Quota | `BASE_QUOTA_SECONDS` | `900s` (`15m`) |
| Mandatory Cooldown | `COOLDOWN_SECONDS` | `1,200s` (`20m`) |
| Overtime Micro-Burst | `OVERTIME_BURST_SECONDS` | `180s` (`+3m`) |
| Max Overtime Bursts / Day | `MAX_OVERTIME_BURSTS` | `3` (configurable; optional uncapped mode) |
| Base Intent Gate Delay | `BASE_GATE_SECONDS` | `5s` |
| Overtime Gate Delay | `OVERTIME_GATE_SECONDS` | `10s` (escalates `10s -> 20s -> 30s` per burst if uncapped) |

### State Diagram

```mermaid
stateDiagram-v2
    [*] --> QUOTA_AVAILABLE : New day key (04:00 AM reset)

    QUOTA_AVAILABLE --> MINDFUL_GATE_BASE : User opens guarded app
    MINDFUL_GATE_BASE --> QUOTA_AVAILABLE : User cancels / selects Boredom & exits
    MINDFUL_GATE_BASE --> ACTIVE_BASE_SESSION : 5s pause & intent confirmed

    ACTIVE_BASE_SESSION --> QUOTA_AVAILABLE : User leaves app / screen off (remaining > 0s)
    ACTIVE_BASE_SESSION --> HARD_CLOSE : Base quota reaches 0s

    HARD_CLOSE --> MANDATORY_COOLDOWN : GLOBAL_ACTION_HOME + Lock Interceptor + start 20m timer

    MANDATORY_COOLDOWN --> MANDATORY_COOLDOWN : Guarded app opened (instant redirect to Cooldown Screen)
    MANDATORY_COOLDOWN --> OVERTIME_READY : 20m monotonic cooldown expires (burstsRemaining > 0)
    MANDATORY_COOLDOWN --> DAILY_EXHAUSTED : 20m expires & burstsRemaining == 0

    OVERTIME_READY --> OVERTIME_GATE : User taps Request +3m Overtime
    OVERTIME_GATE --> OVERTIME_READY : User cancels / exits
    OVERTIME_GATE --> ACTIVE_OVERTIME_BURST : 10s friction gate + intent confirmed (grants +180s)

    ACTIVE_OVERTIME_BURST --> ACTIVE_OVERTIME_BURST : Pause/resume while burstRemaining > 0s
    ACTIVE_OVERTIME_BURST --> HARD_CLOSE : Burst hits 0s (burstsUsed++, start new 20m cooldown)

    DAILY_EXHAUSTED --> QUOTA_AVAILABLE : Next day key (04:00 AM reset)

    note right of MANDATORY_COOLDOWN
        Single-app 15m Emergency Exception
        can temporarily override lock for that
        packageName only (once per 72h).
    end note
```

### Detailed State Rules
1. **`QUOTA_AVAILABLE`**
   - Shared pool starts at `900s` (`15:00`) at `04:00 AM`.
   - When opening any guarded app, the user passes `MINDFUL_GATE_BASE` (`5s` breathing pause + intent selection).
   - Once inside (`ACTIVE_BASE_SESSION`), the native Kotlin ticker counts down `baseQuotaRemainingSec` every `1s` and updates the floating monochrome pill.
2. **`HARD_CLOSE` Action (Zero Grace)**
   - Triggered the instant `baseQuotaRemainingSec == 0` **or** `overtimeBurstRemainingSec == 0`.
   - `GuardAccessibilityService` immediately calls `performGlobalAction(GLOBAL_ACTION_HOME)` and starts the fullscreen **Lock Interceptor Activity** (`FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_CLEAR_TOP`).
   - `0s` grace period — no "just finish this reel" button.
   - Immediately sets `cooldownUntilMono = nowMono + 1_200_000ms` (`20 minutes`).
3. **`MANDATORY_COOLDOWN`**
   - Duration: **`20 minutes` (`1,200s`)** strictly enforced after the 15-minute base quota ends **AND** after every `+3m` overtime burst ends.
   - Opening any guarded app while `nowMono < cooldownUntilMono` triggers immediate redirection to the Lock Screen showing the exact remaining countdown (`MM:SS`) and, if eligible for that specific app, the **Emergency Exception** button.
   - **Carry-over Rule:** If a cooldown is still active across the `04:00 AM` boundary, the cooldown completes normally before the new day's quota becomes usable.
4. **`OVERTIME_GATE` → `ACTIVE_OVERTIME_BURST`**
   - Available only when `baseQuotaRemainingSec == 0`, no `MANDATORY_COOLDOWN` is active, and `overtimeBurstsUsedToday < MAX_OVERTIME_BURSTS` (or always available if user explicitly enables uncapped mode).
   - User must complete the **10-second `OVERTIME_GATE`** (breathing timer + mandatory reason check).
   - In **uncapped mode** (optional setting), gate duration escalates per daily burst: `10s -> 20s -> 30s -> 30s...`.
   - Grants **exactly `+180s` (`3:00`)** of shared overtime budget. At `00:00`, fires `HARD_CLOSE` and starts a fresh **`20-minute` `MANDATORY_COOLDOWN`**.
5. **`DAILY_EXHAUSTED`**
   - Reached when `baseQuotaRemainingSec == 0`, `overtimeBurstsUsedToday >= MAX_OVERTIME_BURSTS` (when cap is enabled), and the final `20m` cooldown completes.
   - Guarded apps remain locked until `04:00 AM` next day (only the per-app `72h` Emergency Exception or an already-active pre-booked Vacation Pass can override).

---

## 3. Per-App 72-Hour Emergency Exception Rules

- **Scope:** Strictly per **`packageName`**. Activating an exception for `com.facebook.katana` unlocks **only Facebook** and leaves Instagram, X, TikTok, etc. completely locked.
- **Grant Duration:** **`15 minutes` (`900s`)** of uninterrupted access for that single package, ignoring active `MANDATORY_COOLDOWN` or `DAILY_EXHAUSTED` state.
  - Timer behaves as an active-session countdown (or optional continuous wall/monotonic 15m pass window — default: **15m active foreground time within a 30m max window** so opening it briefly doesn't waste the pass, while still preventing leaving an exception open all day).
- **Rolling Lockout Period:** **`72 hours` (`259,200s` = 3 full days)** measured from the exact activation timestamp:
  ```text
  isExceptionEligible(pkg, now) =
    lastExceptionAt[pkg] == null ||
    monotonicElapsedSince(lastExceptionAt[pkg], now) >= 259_200_000L
  ```
- **Interaction with Shared Quota:** An Emergency Exception does **not** deduct from or reset the daily shared `15m` base quota, and does **not** consume an overtime burst.
- **When Exception Expires:** Immediately executes `HARD_CLOSE` (`GLOBAL_ACTION_HOME` + Lock Interceptor). If the shared pool is currently in cooldown or exhausted, normal lock state resumes immediately.

---

## 4. Advance Vacation / Scheduled Break Rules

Vacation Passes let users plan intentional offline-rule relaxation without permitting impulsive self-sabotage.

### Mathematical Constraints
| Rule | Formula / Bound | Default |
| :--- | :--- | :--- |
| **Minimum Lead Time** | `startTime >= bookingTime + MIN_LEAD_MS` | `48 hours` (configurable up to `72 hours`) |
| **Minimum Duration** | `endTime - startTime >= 1 hour` | `1 hour` |
| **Maximum Duration** | `endTime - startTime <= 7 days (168 hours)` | `7 days` |
| **Minimum Cooldown Gap Between Breaks** | `newStartTime >= prevEndTime + MIN_GAP_MS` | `7 days` |
| **Max Future Horizon** | `startTime <= bookingTime + 90 days` | `90 days` |
| **Concurrent Pending Breaks** | At most `1` upcoming scheduled break at a time | `1` |

### Allowed vs. Disallowed Mutations
- **Allowed anytime (`0s` delay):**
  - **Cancel** an upcoming or currently active break.
  - **Shorten** duration (`newEndTime < currentEndTime`).
  - **Push start time later** (`newStartTime > currentStartTime`, still respecting `7-day` gap rules).
- **Disallowed:**
  - Starting a break immediately or within `< 48 hours` of booking.
  - Moving an already-booked `startTime` earlier.
  - Extending `endTime` past the originally booked duration without cancelling and creating a new booking that satisfies the `48-hour` lead time.

### Behavior While Break Is Active
- Guarded social media apps bypass `baseQuota`, `MANDATORY_COOLDOWN`, and `OVERTIME_GATE`.
- Floating micro-timer switches to a quiet subtle indicator (`Break · 11h left`) — or optionally hides during break.
- Daily Screen Time tracking continues recording passively so the user still has honest visibility.
- The moment `now >= breakEndTime`, enforcement automatically resumes on the very next foreground event (or immediately if a guarded app is currently open).

---

## 5. Anti-Tamper & Commitment Lock Logic

### A. Monotonic Clock Verification (Clock-Jump Immunity)
Relying solely on `System.currentTimeMillis()` allows any user to set Android's date ahead 3 days to bypass `20m` cooldowns, `72h` exceptions, or `48h` vacation waits.

**Stored Clock Anchor Tuple:**
```kotlin
data class ClockAnchor(
    val wallTimeMs: Long,           // System.currentTimeMillis()
    val elapsedRealtimeMs: Long,    // SystemClock.elapsedRealtime() (monotonic since boot)
    val bootCount: Int,             // Settings.Global.BOOT_COUNT
    val cumulativeElapsedMs: Long   // Accumulated monotonic time across prior boots
)
```

**Verification Rules:**
1. **Same Boot (`currentBootCount == anchor.bootCount`):**
   - Authoritative elapsed delta = `currentElapsedRealtimeMs - anchor.elapsedRealtimeMs`.
   - Manual wall-clock jumps (`ACTION_TIME_CHANGED` / `ACTION_TIMEZONE_CHANGED`) are **completely ignored** for all timers (`20m`, `72h`, `48h`, `24h`).
2. **Across Reboot (`currentBootCount > anchor.bootCount`):**
   - Triggered by `BootReceiver` on `ACTION_BOOT_COMPLETED` / `ACTION_LOCKED_BOOT_COMPLETED`.
   - Compares `wallDelta = max(0, currentWall - anchor.wallTimeMs)` against persisted pre-shutdown anchor saved periodically (and on `ACTION_SHUTDOWN`).
   - If `wallDelta` is negative or anomalously jumped forward (`> 7 days` in a reboot with no matching prior elapsed tick), mark state **`CLOCK_TAMPER_SUSPECTED`**: freeze cooldown countdown progression until `wallTime` returns to sane monotonic continuity or require user to confirm automatic network time (`Settings.Global.AUTO_TIME == 1`).

### B. Asymmetric Rule Modification (24-Hour Cooling-Off Delay)
Every configuration change is classified at save time:

| Change Direction | Examples | Activation Delay |
| :--- | :--- | :--- |
| **Stricter (`TIGHTEN`)** | Decreasing `baseQuota` (`15m → 10m`), increasing `cooldown` (`20m → 30m`), adding an app to Guarded Social, lowering daily screen-time warning, increasing vacation lead time (`48h → 72h`), lowering max overtime bursts | **Immediate (`0s`)** |
| **Looser (`RELAX`)** | Increasing `baseQuota` (`15m → 30m`), decreasing `cooldown` (`20m → 10m`), removing an app from Guarded Social, raising/disabling overtime burst cap, shortening vacation lead time (`48h → 24h`), shortening `72h` exception lockout | **`24 hours` (`PENDING_RELAXATION`)** |

- Pending relaxations display a clear banner inside Guard Settings with a **1-tap "Cancel Change"** button.
- Only one pending relaxation per rule key can exist; updating it resets the `24-hour` timer to prevent incremental drift.

---

## 6. Critical Edge Cases

| Scenario | Required Handling |
| :--- | :--- |
| **Switching rapidly between Instagram & X** | Both share the same live `baseQuotaRemainingSec` / `burstRemainingSec`. Switching pauses briefly on launcher transit and immediately resumes countdown on the next guarded package. |
| **Screen turns off while social app is open** | `ACTION_SCREEN_OFF` receiver immediately pauses the ticker and hides the floating pill. Ticker resumes only when `ACTION_USER_PRESENT` fires and foreground app is still guarded. |
| **User force-stops launcher or reboots mid-cooldown** | Cooldown end timestamp is persisted synchronously in native storage before `HARD_CLOSE`. On reboot, `BootReceiver` re-evaluates anchor and `GuardAccessibilityService` re-binds automatically. |
| **Split-screen / Picture-in-Picture (PiP)** | If a guarded package becomes active in any visible window reported by `AccessibilityService`, count active session time and apply `HARD_CLOSE` on expiry (note: PiP detection best-effort via `getWindows()` when permitted). |
| **New social app installed mid-day** | `PACKAGE_ADDED` broadcast checks default package list; if matched, immediately marks it guarded and applies current day's remaining shared quota (or cooldown). |
| **Android AccessibilityService killed by OEM** | On launcher resume, `LauncherModule` checks if `GuardAccessibilityService` is enabled; if disabled unexpectedly, shows a calm top warning on Home Screen with 1-tap jump to Accessibility Settings and battery-optimization exemption guidance. |
