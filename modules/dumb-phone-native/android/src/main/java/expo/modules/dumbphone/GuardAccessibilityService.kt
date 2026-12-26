package expo.modules.dumbphone

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.PowerManager
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.view.inputmethod.InputMethodManager
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Autonomous Kotlin AccessibilityService enforcing quotas, cooldowns, and Shorts/Reels blocking.
 *
 * Phone-Safety & OWASP Invariants:
 * - Zero dependency on the JS thread being alive.
 * - Immediately ignores all `isPassword` nodes and Critical System Allowlist packages.
 * - Caps automated HARD_CLOSE redirects via `RedirectCircuitBreaker` (3 / 5s -> 10s pause).
 * - Runs the 1Hz coroutine strictly while screen is interactive, unlocked, and guarded app visible.
 */
class GuardAccessibilityService : AccessibilityService() {
  private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private val circuitBreaker = RedirectCircuitBreaker()
  private lateinit var overlay: FloatingTimerOverlay
  private var tickerJob: Job? = null
  private var currentGuardedPkg: String? = null
  private var currentTickerIsException: Boolean = false

  private val shortFormViewIds: Map<String, List<String>> = mapOf(
    "com.google.android.youtube" to listOf(
      "com.google.android.youtube:id/reel_player_page_container",
      "com.google.android.youtube:id/reel_recycler",
      "com.google.android.youtube:id/shorts_player_container"
    ),
    "com.instagram.android" to listOf(
      "com.instagram.android:id/clips_viewer_view_pager",
      "com.instagram.android:id/clips_video_container"
    ),
    "com.facebook.katana" to listOf(
      "com.facebook.katana:id/fb_shorts_viewer",
      "com.facebook.katana:id/reels_viewer_container"
    )
  )

  private val screenStateReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      when (intent?.action) {
        Intent.ACTION_SCREEN_OFF -> {
          GuardPreferences.clearBiometricUnlock(this@GuardAccessibilityService)
          stopTickerAndHide()
        }
        Intent.ACTION_USER_PRESENT -> {
          val pkg = currentGuardedPkg ?: resolveActiveForegroundPackage() ?: return
          val guarded = GuardPreferences.getGuardedPackages(this@GuardAccessibilityService)
          if (guarded.contains(pkg)) {
            handleGuardedPackageForeground(pkg)
          }
        }
      }
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    overlay = FloatingTimerOverlay(this)
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_USER_PRESENT)
    }
    ContextCompat.registerReceiver(
      this,
      screenStateReceiver,
      filter,
      ContextCompat.RECEIVER_NOT_EXPORTED
    )
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    val pkg = event.packageName?.toString() ?: return

    // Phone-Safety & OWASP M6: never inspect password fields.
    if (event.source?.isPassword == true) {
      return
    }

    // Ignore our own FloatingTimerOverlay window events; stop only when user actually opens our Activity.
    if (pkg == SafetyAllowlist.SELF_PACKAGE) {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
        val cls = event.className?.toString() ?: ""
        if (cls.contains("Activity", ignoreCase = true)) {
          stopTickerAndHide()
        }
      }
      return
    }

    // Ignore transient system UI (status bar, volume slider, gesture bar, toasts/autofill) and soft keyboards so the timer never flickers.
    if (pkg == "android" || pkg == "com.android.systemui" || isInputMethodPackage(pkg)) {
      return
    }

    // Other critical system apps (e.g., Phone call screen, Settings) stop the timer only when actually foreground.
    if (SafetyAllowlist.isCriticalSystemPackage(pkg)) {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
        val activeFg = resolveActiveForegroundPackage()
        if (activeFg == pkg) {
          GuardPreferences.clearBiometricUnlockIfLeft(this, pkg)
          stopTickerAndHide()
        }
      }
      return
    }

    if (event.eventType == AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) {
      if (GuardPreferences.isShortsBlockerEnabled(this) &&
        !GuardPreferences.isVacationActiveNow(this) &&
        shortFormViewIds.containsKey(pkg)
      ) {
        val root = rootInActiveWindow ?: return
        if (!root.isPassword && containsShortFormNode(pkg, root)) {
          if (circuitBreaker.allowRedirect(System.currentTimeMillis())) {
            performGlobalAction(GLOBAL_ACTION_BACK)
          }
        }
      }
      // Self-heal floating timer pill if user is actively scrolling inside a guarded app and pill got detached/stopped.
      val guarded = GuardPreferences.getGuardedPackages(this)
      if (guarded.contains(pkg) && !GuardPreferences.isVacationActiveNow(this)) {
        val needsHeal = tickerJob?.isActive != true || currentGuardedPkg != pkg || (::overlay.isInitialized && !overlay.isShowing())
        if (needsHeal) {
          val locked = GuardPreferences.getLockedPackages(this)
          if (!locked.contains(pkg) || GuardPreferences.isBiometricUnlocked(this, pkg)) {
            handleGuardedPackageForeground(pkg)
          }
        }
      }
      return
    }

    if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return

    GuardPreferences.clearBiometricUnlockIfLeft(this, pkg)

    // Biometric / Device PIN App Lock enforcement for locked packages (covers recents/notification/shortcut launches too).
    if (GuardPreferences.getLockedPackages(this).contains(pkg) &&
      !GuardPreferences.isBiometricUnlocked(this, pkg)
    ) {
      stopTickerAndHide()
      if (circuitBreaker.allowRedirect(System.currentTimeMillis())) {
        openRoute("unlock", pkg, "biometric")
      }
      return
    }

    val guarded = GuardPreferences.getGuardedPackages(this)
    if (!guarded.contains(pkg) || GuardPreferences.isVacationActiveNow(this)) {
      // Keep the pill alive if a transient dialog/toast fired while a guarded app is still the active application window.
      val activeRootPkg = resolveActiveForegroundPackage()
      if (currentGuardedPkg != null && !GuardPreferences.isVacationActiveNow(this) && activeRootPkg == currentGuardedPkg) {
        return
      }
      stopTickerAndHide()
      return
    }

    handleGuardedPackageForeground(pkg)
  }

  private fun handleGuardedPackageForeground(pkg: String) {
    val clock = MonotonicClockGuard.readAndUpdate(this)
    GuardPreferences.ensureCurrentDay(this, clock.cumulativeElapsedMs)

    // 1. Active single-app 72h Emergency Exception overrides shared cooldown/exhausted locks.
    val excRemaining = GuardPreferences.getActiveExceptionRemaining(this, pkg, clock.cumulativeElapsedMs)
    if (excRemaining > 0) {
      currentGuardedPkg = pkg
      startTickerIfEligible(pkg, isException = true)
      return
    }

    // 2. Active mandatory shared cooldown locks every guarded app.
    val cooldownUntil = GuardPreferences.getCooldownUntilMonoMs(this)
    if (cooldownUntil > 0L && clock.cumulativeElapsedMs < cooldownUntil) {
      stopTickerAndHide()
      enforceHardClose(pkg, "cooldown")
      return
    }

    // 3. Active base or overtime session continues ticking with floating pill.
    val remaining = GuardPreferences.getActiveSessionRemaining(this)
    if (remaining > 0) {
      currentGuardedPkg = pkg
      startTickerIfEligible(pkg, isException = false)
      return
    }

    // 4. No active session or cooldown: route based on base quota / overtime / exhausted state.
    stopTickerAndHide()
    when {
      GuardPreferences.isBaseQuotaAvailable(this) -> openRoute("gate", pkg, "base")
      GuardPreferences.canUseOvertime(this) -> enforceHardClose(pkg, "cooldown")
      else -> enforceHardClose(pkg, "exhausted")
    }
  }

  private fun startTickerIfEligible(pkg: String, isException: Boolean) {
    if (!isScreenUnlockedAndInteractive()) {
      stopTickerAndHide()
      return
    }
    if (tickerJob?.isActive == true &&
      currentGuardedPkg == pkg &&
      currentTickerIsException == isException &&
      (!::overlay.isInitialized || overlay.isShowing())
    ) {
      return
    }

    tickerJob?.cancel()
    currentGuardedPkg = pkg
    currentTickerIsException = isException

    // Render initial pill immediately before the first 1s delay so there is zero flicker.
    val initClock = MonotonicClockGuard.readAndUpdate(this)
    GuardPreferences.ensureCurrentDay(this, initClock.cumulativeElapsedMs)
    val initialRemaining = if (isException) {
      GuardPreferences.getActiveExceptionRemaining(this, pkg, initClock.cumulativeElapsedMs)
    } else {
      GuardPreferences.getActiveSessionRemaining(this)
    }
    if (initialRemaining > 0 && ::overlay.isInitialized) {
      overlay.showOrUpdate(initialRemaining)
    }

    var lastTickElapsedMs = SystemClock.elapsedRealtime()
    var missingFgTicks = 0

    tickerJob = serviceScope.launch {
      while (isActive) {
        delay(1000L)
        if (!isScreenUnlockedAndInteractive() || GuardPreferences.isVacationActiveNow(this@GuardAccessibilityService)) {
          stopTickerAndHide()
          break
        }

        val guarded = GuardPreferences.getGuardedPackages(this@GuardAccessibilityService)
        val fg = resolveActiveForegroundPackage()
        if (fg == null) {
          missingFgTicks += 1
          if (missingFgTicks >= 3) {
            stopTickerAndHide()
            break
          }
          continue
        }
        missingFgTicks = 0
        if (!guarded.contains(fg)) {
          stopTickerAndHide()
          break
        }

        val nowElapsedMs = SystemClock.elapsedRealtime()
        val deltaSec = ((nowElapsedMs - lastTickElapsedMs) / 1000L).toInt()
        if (deltaSec <= 0) continue
        lastTickElapsedMs += deltaSec * 1000L

        val tickClock = MonotonicClockGuard.readAndUpdate(this@GuardAccessibilityService)
        if (isException) {
          val excLeft = GuardPreferences.decrementActiveException(
            this@GuardAccessibilityService,
            pkg,
            tickClock.cumulativeElapsedMs,
            deltaSec
          )
          if (::overlay.isInitialized) {
            overlay.showOrUpdate(excLeft)
          }
          if (excLeft <= 0) {
            stopTickerAndHide()
            enforceHardClose(pkg, "cooldown")
            break
          }
        } else {
          val nextRemaining = GuardPreferences.decrementActiveSession(
            this@GuardAccessibilityService,
            deltaSec,
            tickClock.cumulativeElapsedMs
          )
          if (::overlay.isInitialized) {
            overlay.showOrUpdate(nextRemaining)
          }
          if (nextRemaining <= 0) {
            val cooldownMs = GuardPreferences.getCooldownDurationMs(this@GuardAccessibilityService)
            GuardPreferences.setCooldownUntilMonoMs(
              this@GuardAccessibilityService,
              tickClock.cumulativeElapsedMs + cooldownMs,
              pkg
            )
            stopTickerAndHide()
            enforceHardClose(pkg, "cooldown")
            break
          }
        }
      }
    }
  }

  private fun resolveActiveForegroundPackage(): String? {
    try {
      val appWindows = windows?.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
      if (!appWindows.isNullOrEmpty()) {
        val sorted = appWindows.sortedWith(
          compareByDescending<AccessibilityWindowInfo> { it.isActive }
            .thenByDescending { it.isFocused }
        )
        for (w in sorted) {
          val wp = w.root?.packageName?.toString() ?: continue
          if (wp == "android" || wp == "com.android.systemui" || isInputMethodPackage(wp)) {
            continue
          }
          return wp
        }
      }
    } catch (_: Exception) {
      // Fallback to rootInActiveWindow
    }
    return try {
      val rp = rootInActiveWindow?.packageName?.toString()
      if (rp == null || rp == "android" || rp == "com.android.systemui" || isInputMethodPackage(rp)) {
        null
      } else {
        rp
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun enforceHardClose(pkg: String, reason: String) {
    if (!circuitBreaker.allowRedirect(System.currentTimeMillis())) return
    performGlobalAction(GLOBAL_ACTION_HOME)
    openRoute("lock", pkg, reason)
  }

  private fun openRoute(route: String, pkg: String, param: String) {
    try {
      val safePkg = Uri.encode(pkg)
      val key = if (route == "gate") "mode" else "reason"
      val uri = Uri.parse("dumbphone://$route?pkg=$safePkg&$key=${Uri.encode(param)}")
      val intent = Intent(Intent.ACTION_VIEW, uri).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      }
      startActivity(intent)
    } catch (_: Exception) {
      // Never crash system AccessibilityService
    }
  }

  private fun containsShortFormNode(pkg: String, root: AccessibilityNodeInfo): Boolean {
    val ids = shortFormViewIds[pkg] ?: return false
    for (id in ids) {
      val matches = try {
        root.findAccessibilityNodeInfosByViewId(id)
      } catch (_: Exception) {
        emptyList()
      }
      if (!matches.isNullOrEmpty()) return true
    }
    return false
  }

  private fun isInputMethodPackage(pkg: String): Boolean {
    return try {
      val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager ?: return false
      imm.enabledInputMethodList.any { it.packageName == pkg }
    } catch (_: Exception) {
      false
    }
  }

  private fun isScreenUnlockedAndInteractive(): Boolean {
    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?: return false
    return pm.isInteractive && !km.isKeyguardLocked
  }

  private fun stopTickerAndHide() {
    tickerJob?.cancel()
    tickerJob = null
    currentGuardedPkg = null
    currentTickerIsException = false
    if (::overlay.isInitialized) {
      overlay.hide()
    }
  }

  override fun onInterrupt() {
    stopTickerAndHide()
  }

  override fun onDestroy() {
    stopTickerAndHide()
    try {
      unregisterReceiver(screenStateReceiver)
    } catch (_: Exception) {
    }
    serviceScope.cancel()
    super.onDestroy()
  }
}
