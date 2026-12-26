# 01 — Product Requirements Document (PRD)

## 1. Product Goals & Non-Goals

### Goals
- Transform an Android smartphone into an intentional, text-only **"Dumb Phone"** that removes passive dopamine triggers while keeping all essential tools and utilities accessible.
- Eliminate compulsive **brain-rot loops** (endless scrolling, reflex app-switching, Reels/Shorts binges, and notification pull-backs).
- Provide friction systems calibrated for **realistic self-discipline**: strict enough to interrupt autopilot behavior, with explicit, rate-limited escape hatches for genuine emergencies and pre-planned breaks.
- Maintain near-zero latency when pressing the Home button and negligible idle battery overhead.

### Non-Goals
- **Not a Parental Control / Device Owner app:** Designed for consenting self-control. It does not require Device Policy Manager / MDM enrollment or factory-reset protection.
- **No iOS Launcher Replacement:** iOS prohibits replacing the default Home Screen, running background `AccessibilityService` monitors, or cancelling third-party notifications. iOS support is out of scope for the launcher and background enforcement engine.
- **No Icon Themes, Wallpapers, or Widgets:** Keeping the UI strictly monochrome and text-only is a core product constraint, not a missing feature.
- **No Cloud Account Requirement (v1):** All quotas, usage metrics, rules, and notification digests are stored locally on-device for privacy, speed, and offline reliability.

---

## 2. Home Screen & Daily Screen Time Warning

The Home Screen is the single anchor view when pressing Android's Home button.

### Visual Layout Constraints
- Pure **`#000000` OLED black** background to eliminate visual glare and save power.
- High-contrast white/muted-gray typography only — **zero app icons, zero notification badges, zero colored dots, zero promotional banners**.

### Required Elements
1. **Header / Time Awareness Block**
   - Current **Clock** (`HH:mm`, subtle minimal weight) and **Date** (day, date).
   - **Battery %** indicator (minimal text).
   - **Live Today's Screen Time** readout (e.g., `1h 45m`), calculated from Android `UsageStatsManager` starting at the configured day boundary (`04:00 AM`).
   - **Thin Progress Bar** reflecting Today's Screen Time relative to the configured daily phone limit.
2. **Daily Screen Time Warning System**
   - User-configurable daily total phone screen-time target (default: **`2h 30m`**).
   - **`< 80%` (Normal):** Calm monochrome white/gray readout and subtle thin hairline bar.
   - **`80% – 99%` (Approaching Limit):** Soft **Amber** visual indicator on the screen-time text and progress bar with a quiet status note (e.g., `25m left today`).
   - **`>= 100%` (Exceeded):** High-contrast warning banner on the Home Screen (`Daily limit exceeded by +Xm`) plus an optional **5-second mindful friction pause** before launching non-essential apps.
3. **Favorites List (Pinned Essential Apps)**
   - **5 to 7 text-only slots** (e.g., Phone, Messages/WhatsApp, Camera, Maps, Calendar, Notes, Banking).
   - **Hard Rule:** Apps assigned to the **Guarded Social Media** category **cannot** be pinned to Favorites. Attempting to pin one explains why and suggests accessing it through the drawer under its daily budget.
4. **Navigation Gestures**
   - **Swipe Up** → Opens the Instant Text App Drawer with focused search input.
   - **Swipe Right / Left (or discrete minimal footer action)** → Opens the **Mindful Guard Hub** (Social quota status, Emergency Exceptions, Scheduled Breaks, Notification Digest, Settings).

---

## 3. App Drawer & Utility Apps

All non-guarded apps (utilities, banking, navigation, music, work chat, browser, camera, etc.) remain **100% usable** with zero artificial limits.

### Functional Requirements
- **Text-Only Alphabetical List:** Fast virtualized rendering via `@shopify/flash-list`; zero icon bitmaps loaded or rendered.
- **Instant Keyboard Search:** Optional auto-focus keyboard on drawer open. Typing filters apps instantaneously (case-insensitive substring and fuzzy prefix matching).
- **Auto-Launch on Unique Match:** When the search filter narrows down to exactly **1 visible app**, automatically launch it without requiring an extra tap *(toggleable in Settings)*.
- **Hide Apps:** Allow users to hide rarely used or mildly distracting apps from the drawer and default search results (accessible via a Hidden Apps management screen inside Settings).
- **Rename Apps:** Replace alluring or brand-heavy app labels with neutral, boring descriptions (e.g., `Instagram` → `Social Check`, `YouTube` → `Video Tool`) to blunt habitual tapping triggers.
- **Work Profile Support:** Enumerate and launch Android Work Profile apps alongside personal apps using `LauncherApps`, displaying a subtle monochrome `[W]` tag.
- **Guarded App Status Indicators:** Social media apps in the drawer display only a tiny neutral text status next to their name (e.g., `12m left`, `Locked · 14m`, or `Exception ready`). No red badges.

---

## 4. Social Media Guarded Category

Apps placed in the **Guarded Social Media** category are governed by the shared daily quota, `+3m` micro-burst overtime, and `20m` mandatory cooldown state machine (see [02-rules-and-state-machine.md](./02-rules-and-state-machine.md)).

### Default Detected Package List
During onboarding and whenever new apps are installed, the app automatically flags known social/doomscrolling packages as recommended Guarded Apps:

| App | Android Package Name(s) |
| :--- | :--- |
| Instagram | `com.instagram.android` |
| X (Twitter) | `com.twitter.android` |
| Facebook | `com.facebook.katana`, `com.facebook.lite` |
| TikTok | `com.zhiliaoapp.musically`, `com.ss.android.ugc.trill` |
| Snapchat | `com.snapchat.android` |
| Threads | `com.instagram.barcelona` |
| Reddit | `com.reddit.frontpage` |
| Pinterest | `com.pinterest` |

### Manual Category Assignment
- Users can **add** any installed app to the Guarded Social Media category immediately (`0s` delay — stricter rule).
- Users can **remove** an app from the Guarded Social Media category only through the **24-hour cooling-off delay** (see Anti-Cheat Guard below), preventing impulsive un-guarding during a craving.
- Apps like **YouTube** (`com.google.android.youtube`) can optionally be left out of full-app blocking while still protected by the **Short-Form Video Blocker** so educational/long-form content remains accessible.

---

## 5. Emergency Exceptions & Advance Vacation Booking

### User Stories — Per-App Emergency Exception
- *As a user locked out of Facebook during a 20-minute cooldown, I need to check an urgent family/work message without unlocking Instagram or TikTok.*
- *As a user prone to rationalizing "just one more exception", I want the app to enforce a strict 3-day (`72-hour`) per-app lockout after I use an emergency pass.*

**Functional Constraints:**
- Grants a **`15-minute` uninterrupted pass** for **one specific `packageName`**.
- Immediately displays the exact remaining lockout countdown after use (e.g., `Next exception available in 2d 14h 18m`).
- Cannot be used simultaneously to bypass rules across all apps (each app tracks its own `72h` window).
- Requires confirming a short friction prompt (e.g., typing or selecting the urgent reason) so it cannot be tapped accidentally.

### User Stories — Advance Vacation / Scheduled Break Pass
- *As a user going on a weekend trip or holiday, I want to schedule a temporary relaxation window ahead of time.*
- *As a user fighting impulse scrolling, I want it to be mathematically impossible to activate a break for "right now" or "tonight".*

**Functional Constraints:**
- Must be booked at least **`48 hours` (2 days) in advance** (configurable up to `72 hours`).
- Supports selecting a future start date/time and bounded duration (`1h` min to `7 days` / `168h` max, supporting both hourly and multi-day breaks).
- Enforces a **`7-day` minimum gap** between breaks to stop pre-booking every weekend in advance.
- While waiting for a scheduled break, users may **cancel** it or **shorten** its duration immediately, or push its start time later — but can never pull it earlier.

---

## 6. Brain-Rot Killing Suite

Beyond basic time quotas, the product includes five targeted countermeasures against modern short-form and push-notification addiction:

1. **Short-Form Video Blocker (`YouTube Shorts` & `Reels`)**
   - Uses `AccessibilityService` to detect when the user enters **YouTube Shorts**, **Instagram Reels**, or **Facebook Reels** players.
   - Automatically triggers `GLOBAL_ACTION_BACK` (or redirects home) to kick the user out of the infinite feed while allowing **long-form YouTube videos**, subscriptions, and direct messages to continue working normally.
   - Detection rules/view IDs are structured in an updatable local rule schema so app updates from Google/Meta can be patched cleanly.
2. **Mindful Breathing & Intent Gate**
   - Before launching a guarded social app (and optionally non-essential apps once Daily Screen Time hits `100%`), shows a calm `5–10s` black-and-white breathing pause.
   - Prompts a single-tap intent check:
     - **Specific Message** (proceed after timer)
     - **Work / Task** (proceed after timer)
     - **Boredom / Habit** (highlights *"Close App"* as the primary action to break autopilot)
3. **Floating Monochrome Micro-Timer Pill**
   - While inside any guarded social app (during base quota, `+3m` overtime, or `15m` emergency pass), displays a tiny black-and-white floating pill (`02:41`) in a screen corner.
   - Eliminates **time blindness** — the #1 driver of accidental 40-minute scrolls.
   - Draggable along screen edges so it never blocks critical buttons, and automatically hides the moment the user exits the app.
4. **Social Notification Shield (Silent Digest)**
   - Uses `NotificationListenerService` to intercept notifications from guarded social apps before they buzz or clutter the status bar.
   - Archives sender, app name, timestamp, and preview text into a local **Silent Digest** screen inside the launcher, allowing the user to batch-review notifications intentionally rather than being pulled back in on every dopamine ping.
   - Users can configure an exception to allow urgent DM notifications if desired (optional future refinement; default silences all guarded social notifications).
5. **Anti-Cheat & Self-Sabotage Guard**
   - **Monotonic Clock Verification:** Uses Android's `SystemClock.elapsedRealtime()` anchored against boot count and system broadcasts so changing the phone's date/time forward cannot unlock cooldowns, 72h exceptions, or 48h vacation passes.
   - **24-Hour Rule-Relaxation Delay:** Any change that **tightens** discipline applies immediately (`0s`). Any change that **weakens** discipline (increasing daily quota, removing an app from the guarded list, raising overtime burst cap, shortening cooldown, lowering vacation lead time) enters a **`24-hour` pending queue** before taking effect and can be cancelled with one tap at any time.
