package expo.modules.dumbphone

import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import androidx.core.content.ContextCompat

/**
 * OPTIONAL Shorts/Reels blocker service (scoped strictly to YouTube, Instagram, and Facebook).
 *
 * Banking-Safe Design:
 * - Quota accounting, cooldowns, biometric lock, and the floating timer live in `UsageGuardService`
 *   (powered by `UsageStatsManager` with zero AccessibilityService requirement).
 * - Whenever `bankingSafeMode` is ON (default), this service automatically invokes `disableSelf()`
 *   so banking/payment apps like InstaPay Egypt never detect an active third-party AccessibilityService.
 */
class GuardAccessibilityService : AccessibilityService() {
  companion object {
    @Volatile
    var activeInstance: GuardAccessibilityService? = null

    fun disableNow(): Boolean {
      FloatingTimerOverlayManager.hideImmediately()
      val inst = activeInstance ?: return false
      return try {
        inst.disableSelf()
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  private val circuitBreaker = RedirectCircuitBreaker()
  private var receiverRegistered = false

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
      if (intent?.action == Intent.ACTION_SCREEN_OFF) {
        FloatingTimerOverlayManager.hideImmediately()
      }
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    activeInstance = this

    // Banking-Safe Mode: auto-disable Accessibility immediately so InstaPay / banking apps work.
    if (GuardPreferences.isBankingSafeModeEnabled(this)) {
      FloatingTimerOverlayManager.hideImmediately()
      try {
        disableSelf()
      } catch (_: Exception) {
      }
      return
    }

    val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
    try {
      ContextCompat.registerReceiver(
        this,
        screenStateReceiver,
        filter,
        ContextCompat.RECEIVER_NOT_EXPORTED
      )
      receiverRegistered = true
    } catch (_: Exception) {
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null) return
    val pkg = event.packageName?.toString() ?: return

    // Phone-Safety & OWASP M6: never inspect password fields.
    if (event.source?.isPassword == true) {
      return
    }

    // Never interfere with Dumb-Phone, critical system apps, or sensitive banking/payment apps.
    val sensitive = GuardPreferences.getSensitivePackages(this)
    if (SafetyAllowlist.isCriticalSystemPackage(pkg) ||
      SafetyAllowlist.isSensitiveFinancialPackage(pkg, sensitive)
    ) {
      if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
        FloatingTimerOverlayManager.hideImmediately()
      }
      return
    }

    if (event.eventType != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) return
    if (!GuardPreferences.isShortsBlockerEnabled(this)) return
    if (GuardPreferences.isVacationActiveNow(this)) return
    if (!shortFormViewIds.containsKey(pkg)) return

    // Honor active single-app 72h Emergency Exceptions.
    val clock = MonotonicClockGuard.readAndUpdate(this)
    if (GuardPreferences.getActiveExceptionRemaining(this, pkg, clock.cumulativeElapsedMs) > 0) {
      return
    }

    val root = rootInActiveWindow ?: return
    if (root.isPassword) return
    if (containsShortFormNode(pkg, root)) {
      if (circuitBreaker.allowRedirect(System.currentTimeMillis())) {
        performGlobalAction(GLOBAL_ACTION_BACK)
      }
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

  override fun onInterrupt() {
    FloatingTimerOverlayManager.hideImmediately()
  }

  override fun onDestroy() {
    if (activeInstance === this) {
      activeInstance = null
    }
    if (receiverRegistered) {
      try {
        unregisterReceiver(screenStateReceiver)
      } catch (_: Exception) {
      }
      receiverRegistered = false
    }
    super.onDestroy()
  }
}
