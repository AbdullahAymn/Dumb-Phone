# 05 — UI/UX Design System & Screen Specifications

This document defines the complete **Phase 1 visual and interaction specification** for `Dumb-Phone` before Phase 2 Expo/Kotlin implementation begins.

The companion interactive mockup lives at [design-prototype.html](./design-prototype.html).

---

## 1. Core Visual Principles ("Zero-Dopamine OLED Minimalism")

- **Zero app icons** anywhere in the launcher, drawer, or notification digest.
- **Zero wallpapers, gradients, blur glass, or drop-shadow cards** inside the phone interface.
- **Zero red notification badges, unread dots, or streak/confetti gamification.**
- **Calm, instant, text-first hierarchy:** every pixel on an OLED panel stays dark unless it communicates time, intent, or a single necessary control.
- **98% Monochrome + 2% Strictly Functional Signals:** color appears *only* when warning about elapsed time thresholds or imminent hard closure.

---

## 2. Color Tokens

### Primary Theme — OLED Pitch Black (`default`)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--surface-bg` | `#000000` | Full-screen background (turns off OLED pixels) |
| `--surface-elevated` | `#0A0A0A` | Modal sheets, inline confirmation panels, floating timer pill |
| `--text-primary` | `#F5F5F5` | Clock, Favorites, active titles, countdown digits |
| `--text-secondary` | `#8A8A8A` | Date, subtle metadata, drawer status labels, helper copy |
| `--text-disabled` | `#4D4D4D` | Locked dates (`<48h`), unavailable actions, inactive rows |
| `--border-hairline` | `#1F1F1F` | `1px` structural dividers and pill borders |
| `--cta-primary-bg` | `#F5F5F5` | High-contrast primary button fill (`Close & Return Home`) |
| `--cta-primary-fg` | `#000000` | High-contrast primary button label |

### Secondary Theme — E-Ink Paper Light (`optional`)
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--surface-bg` | `#F7F6F2` | Matte warm paper background |
| `--surface-elevated` | `#ECEAE3` | Sheets and floating pill surface |
| `--text-primary` | `#111111` | Primary ink text |
| `--text-secondary` | `#57534E` | Secondary metadata |
| `--text-disabled` | `#A8A29E` | Locked / disabled items |
| `--border-hairline` | `#E5E3DC` | `1px` hairline dividers |
| `--cta-primary-bg` | `#111111` | Primary inverted button fill |
| `--cta-primary-fg` | `#F7F6F2` | Primary inverted button label |

### Functional Signal Colors (Never Decorative)
| Token | Hex | Strict Trigger Condition |
| :--- | :--- | :--- |
| `--signal-amber` | `#F59E0B` | Daily Screen Time at `80%–99%`, active session pill `< 60s`, or `PENDING_RELAXATION` queue banner |
| `--signal-critical` | `#EF4444` | Daily Screen Time `>= 100%` exceeded banner, or final `15s` before `HARD_CLOSE` |

---

## 3. Typography & Layout Grid

- **Tabular Monospace (`fontVariant: ['tabular-nums']`):** Required for the Home Clock, Today's Screen Time, Floating Micro-Timer Pill (`02:41`), `20:00` Cooldown, `72h` Exception countdowns, and `24h` pending relaxation timer. Prevents horizontal jitter on `1Hz` updates.
- **Geometric Sans (`300` Light / `400` Regular / `500` Medium):** Used for app names, intent prompts, and digest entries. Avoid heavy bold walls of text.
- **Layout & Spacing:**
  - Outer screen horizontal padding: **`24dp`**.
  - Base vertical rhythm: **`8dp` grid**.
  - Home Screen Favorites row height: **`52dp`** minimum tap target (left-aligned, generous vertical breathing room).
  - Drawer & Settings row height: **`48dp`** minimum tap target.
  - Progress bars: ultra-thin **`2px` hairline tracks** (no chunky rounded bars).
  - Hairline dividers: **`1px`** flat borders — zero shadows (`elevation: 0`).

### Typography Scale
| Role | Size / Line Height | Weight | Font Family |
| :--- | :--- | :--- | :--- |
| Clock (`15:42`) | `44sp / 48sp` | `300` | Monospace (`tabular-nums`) |
| Cooldown / Gate Hero Countdown | `52sp / 56sp` | `300` | Monospace (`tabular-nums`) |
| Screen Title | `20sp / 26sp` | `500` | Sans |
| Home Favorite Item | `22sp / 30sp` | `400` | Sans |
| Drawer Row / Body | `16sp / 22sp` | `400` | Sans |
| Metadata / Status Tag | `12sp / 16sp` | `400` | Monospace / Sans |
| Floating Micro-Timer Pill | `13sp / 16sp` | `500` | Monospace (`tabular-nums`) |

---

## 4. Screen-by-Screen Specifications (8 Core Views)

### View 1 — Minimalist Home Screen (`app/index.tsx`)
- **Native Link:** `LauncherModule.kt` (`ROLE_HOME`, `singleTask`), `UsageStatsModule.kt`.
- **Layout (top to bottom):**
  1. Compact time-awareness block: Clock (`15:42`), Date + Battery % (`Saturday, Dec 26 · 78%`).
  2. Live Today's Screen Time readout (`1h 22m` of `2h 30m`) + `2px` hairline progress bar.
  3. Conditional Warning Slot:
     - **`< 80%` (Normal):** Hidden or quiet `1h 08m left today` muted caption.
     - **`80%–99%` (Amber):** Amber readout + bar + `22m left before daily limit`.
     - **`>= 100%` (Exceeded):** Crisp `1px` critical-bordered banner (`Daily limit exceeded by +25m`) + subtle note (`5s pause active on non-essential apps`).
  4. **5–7 text-only Favorites** (`Phone`, `WhatsApp`, `Camera`, `Maps`, `Notes`, `Bank`). Social media apps are barred from Favorites.
  5. Quiet bottom footer: `↑ All Apps` (opens Drawer) and `Guard · 12m →` (opens Guard Hub).

### View 2 — Instant Text App Drawer (`app/drawer.tsx`)
- **Native Link:** `LauncherModule.kt` + MMKV synchronous app list cache.
- **Elements:**
  - Auto-focused bottom- or top-anchored plain text search input with inline `AUTO-LAUNCH · 1 MATCH` pill that lights up when `filteredApps.length === 1`.
  - Virtualized alphabetical `@shopify/flash-list` of text-only rows.
  - Work Profile badge rendered as quiet monochrome `[W]` tag.
  - Right-aligned neutral text status on guarded social apps (`12m pool`, `locked · 18:42`, `exc ready`).
  - Long-press context sheet: `Rename App` (neutralize label), `Hide App`, `Pin to Favorites` (explicitly disabled for Guarded Social apps with short explanation).

### View 3 — Mindful Breathing & Intent Gate (`app/gate.tsx`)
- **Native Link:** Launched via `dumbphone://gate?pkg=...&mode=base|overtime` from `GuardAccessibilityService.kt`.
- **Elements:**
  - Target app name + current mode banner (`Base pool · 12:14 left` or `Overtime burst #1 of 3 · +3:00 then 20:00 lock`).
  - Calm monochrome expanding breathing ring around a live `tabular-nums` countdown (`5s` base entry / `10s` overtime request, escalating `10s -> 20s -> 30s` if uncapped mode is enabled).
  - Mandatory 1-tap Intent Check:
    - `Specific message`
    - `Work / task`
    - `Boredom / habit`
  - **Key Anti-Impulse Flip:** Selecting **`Boredom / habit`** immediately promotes **`Close & Return Home`** as the solid high-contrast primary CTA and demotes entering the app to a quiet secondary link.

### View 4 — Native In-App Overlays (`FloatingTimerOverlay.kt` & Shorts Toast)
- **Native Link:** `WindowManager` (`TYPE_APPLICATION_OVERLAY`, `FLAG_NOT_FOCUSABLE | FLAG_LAYOUT_IN_SCREEN`) + `GuardAccessibilityService.kt`.
- **Floating Micro-Timer Pill:**
  - Ultra-compact monochrome pill (`● 02:41`), draggable to snap along left/right screen edges.
  - States: **Normal** (monochrome), **`< 60s`** (`#F59E0B` dot + border), **Final `15s`** (`#EF4444` dot + single subtle haptic tick at `10s`).
  - Tap-through enabled outside the pill; automatically destroyed on app exit or screen off.
- **Short-Form Video Block Toast:**
  - Displayed briefly after `performGlobalAction(GLOBAL_ACTION_BACK)` exits `YouTube Shorts` or `Reels`: `Shorts blocked · Long-form video stays open`.

### View 5 — Hard Lock, 20m Mandatory Cooldown & `+3m` Overtime (`app/lock.tsx`)
- **Native Link:** Launched immediately by `GuardAccessibilityService.kt` on `HARD_CLOSE` (`0s` grace period).
- **Three Distinct States:**
  1. **`MANDATORY_COOLDOWN` (`20:00`):** Hero countdown (`19:42`), hairline elapsed bar, `Hard close at 15:42 · 0s grace`, disclosure that all guarded apps share the cooldown, quiet escape link to `Emergency Exception (72h)`.
  2. **`OVERTIME_READY` (`+3m` Micro-Burst):** Shown once cooldown expires with bursts remaining (`2 of 3 left today`). Primary button `Request +3m Micro-Burst` explicitly states `180s → auto-close → 20m lock` and routes to View 3 (`10s` gate).
  3. **`DAILY_EXHAUSTED`:** `3 / 3 overtime bursts used`, countdown to `04:00 AM` reset. Only per-app `72h` Emergency Exception or an active pre-booked Vacation Pass can override.

### View 6 — Per-App 72-Hour Emergency Exception (`app/hub/exceptions.tsx`)
- **Native Link:** Shared `SharedPreferences` (`lastExceptionAt[packageName]`) + `MonotonicClockGuard.kt`.
- **Elements:**
  - Clear top rule banner: `15m single-app pass · Once every 72h per app`.
  - Per-app rows showing independent state:
    - **Available:** `Unlock 15m` button opens an inline 1-step urgent-reason confirmation (`Work urgent`, `Family`, `Navigation / logistics`) to block accidental taps.
    - **Active Pass:** Shows remaining pass countdown (`14:59` active).
    - **Locked Out:** Displays exact rolling recovery timer (`2d 14h 18m`) and a `2px` hairline recovery progress bar.

### View 7 — Advance Vacation / Scheduled Break (`app/hub/vacation.tsx`)
- **Native Link:** `MonotonicClockGuard.kt` + `SharedPreferences`.
- **Elements:**
  - Horizontal/grid date selector explicitly disabling today and tomorrow (`< 48h lead-time shield`) so impulsive activation is visibly impossible.
  - Duration chip selector (`6h`, `12h`, `1d`, `2d`, `3d`, `5d`, `7d` — max `7 days / 168h`) + explicit `7-day minimum gap after break ends` caption.
  - Active/Upcoming Break panel:
    - Instant actions (`0s` delay): **`Shorten (-1d / -2h)`**, **`Cancel Break`**.
    - Locked action: **`Move Earlier`** permanently disabled with lock caption.

### View 8 — Guard Hub: Silent Notification Digest & 24h Commitment Lock (`app/hub/digest.tsx` & `settings.tsx`)
- **Native Link:** `NotificationShieldService.kt` (SQLite digest) + `SharedPreferences` (`pendingRelaxations`).
- **Silent Digest View:**
  - Clean chronological text-only feed (`Instagram · 14:12 · Omar: sent a link`), zero app icons, zero unread dots.
  - `Clear All` button + subtle `7-day auto-prune` caption.
- **Rules & 24h Commitment Lock View:**
  - Displays current active parameters (`15m pool`, `+3m × 3`, `20m lock`, `72h exc.`, `48h vac.`, `04:00 reset`).
  - Highlights any queued rule relaxation in an Amber-bordered **`PENDING RELAXATION`** box (e.g., `Base quota: 15m → 30m · Active in 21h 14m`) with a 1-tap **`Cancel Weak-Moment Edit`** button.
  - Quick navigation links to `Manage Guarded Apps`, `Hidden / Renamed Apps`, and `Onboarding / Permissions Health`.

---

## 5. Motion & Haptics Guidelines

- **Motion:** Linear or gentle `ease-in-out` breathing curves only (e.g., `4s` breathing ring on Mindful Gate). Zero springs, bounces, particle effects, or celebratory transitions.
- **Haptics:** One subtle `LIGHT` impact tick at `10s` remaining before `HARD_CLOSE`, and a single crisp `MEDIUM` tick when a cooldown finishes or an exception is confirmed. Zero nagging vibrations during normal phone use.
- **Screen-Off Respect:** All timers, overlays, and animations pause immediately when the screen is off or locked.
