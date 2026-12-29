package expo.modules.dumbphone

import android.app.KeyguardManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.WallpaperManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.view.inputmethod.InputMethodManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Banking-Safe primary background guard engine powered solely by UsageStatsManager.
 *
 * Why this exists:
 * Financial/banking apps (e.g., InstaPay Egypt) crash or show a white screen when any
 * third-party AccessibilityService is enabled. UsageStatsManager cannot inspect screen
 * content or inject touches, so enforcing quotas, cooldowns, biometric locks, and the
 * floating timer here keeps InstaPay and banking apps working smoothly with Accessibility OFF.
 */
class UsageGuardService : Service() {
  companion object {
    private const val CHANNEL_ID = "dumb_phone_guard_fgs"
    private const val NOTIF_ID = 4109
    private const val REDIRECT_DEBOUNCE_MS = 2_500L
    private const val PRIMARY_LOOKBACK_MS = 30L * 60L * 1000L
    private const val EXTENDED_LOOKBACK_MS = 12L * 60L * 60L * 1000L
    private const val MANUAL_LAUNCH_GRACE_MS = 2_500L
    private const val USAGE_STATS_FALLBACK_WINDOW_MS = 180_000L
    private const val USAGE_STATS_MAX_STALE_MS = 120_000L
    private const val MAX_DELTA_SEC = 3

    private val TRANSIENT_SYSTEM_PACKAGES = setOf(
      "android",
      "com.android.systemui",
      "com.android.keyguard",
      "com.miui.fashiongallery",
      "com.heytap.pictorial",
      "com.coloros.lockscreenmagazine",
      "com.samsung.android.dynamiclock",
      "com.google.android.permissioncontroller",
      "com.android.permissioncontroller"
    )

    @Volatile
    private var activeInstance: UsageGuardService? = null

    fun syncServiceState(context: Context) {
      if (LauncherHelper.isUsageStatsGranted(context)) {
        try {
          val intent = Intent(context, UsageGuardService::class.java)
          ContextCompat.startForegroundService(context, intent)
        } catch (_: Exception) {
          // Android 12+ background launch restrictions; will retry next time app is active
        }
      } else {
        stop(context)
      }
    }

    fun notifyAppLaunched(context: Context, packageName: String) {
      syncServiceState(context)
      activeInstance?.onAppLaunchedFromLauncher(packageName)
    }

    fun notifyLauncherForeground(context: Context) {
      FloatingTimerOverlayManager.hideImmediately()
      activeInstance?.onLauncherEnteredForeground()
      syncServiceState(context)
    }

    fun notifyLauncherBackground(context: Context) {
      activeInstance?.onLauncherEnteredBackground()
      syncServiceState(context)
    }

    fun stop(context: Context) {
      try {
        context.stopService(Intent(context, UsageGuardService::class.java))
      } catch (_: Exception) {
      }
    }
  }

  private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  private val circuitBreaker = RedirectCircuitBreaker()
  private val wakeChannel = Channel<Unit>(Channel.CONFLATED)
  private lateinit var overlay: FloatingTimerOverlay
  private var monitorJob: Job? = null

  // Stateless rolling-window foreground tracking state preserved across lock/unlock.
  @Volatile
  private var isLauncherResumed: Boolean = false
  @Volatile
  private var launcherExitedAtWallMs: Long = 0L
  @Volatile
  private var manualLaunchPkg: String? = null
  @Volatile
  private var manualLaunchAtElapsedMs: Long = 0L
  @Volatile
  private var lastKnownAppPkg: String? = null
  @Volatile
  private var lastPersistedFgPkg: String? = null

  private var lastRedirectPkg: String? = null
  private var lastRedirectAtMs: Long = 0L
  private var receiverRegistered = false

  private val screenStateReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      when (intent?.action) {
        Intent.ACTION_SCREEN_OFF -> {
          GuardPreferences.clearBiometricUnlock(this@UsageGuardService)
          FloatingTimerOverlayManager.hideImmediately()
          wakeChannel.trySend(Unit)
        }
        Intent.ACTION_SCREEN_ON,
        Intent.ACTION_USER_PRESENT -> {
          wakeChannel.trySend(Unit)
          ensureMonitorLoopRunning()
        }
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    activeInstance = this
    overlay = FloatingTimerOverlay(this)
    lastKnownAppPkg = GuardPreferences.loadLastKnownForegroundPackage(this)
    lastPersistedFgPkg = lastKnownAppPkg
    promoteToForeground()
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_USER_PRESENT)
    }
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

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    promoteToForeground()
    if (!LauncherHelper.isUsageStatsGranted(this)) {
      stopSelf()
      return START_NOT_STICKY
    }
    ensureMonitorLoopRunning()
    return START_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    syncServiceState(applicationContext)
    super.onTaskRemoved(rootIntent)
  }

  private fun onAppLaunchedFromLauncher(packageName: String) {
    isLauncherResumed = false
    launcherExitedAtWallMs = System.currentTimeMillis()
    manualLaunchPkg = packageName
    manualLaunchAtElapsedMs = SystemClock.elapsedRealtime()
    lastKnownAppPkg = packageName
    persistForegroundPackageIfChanged(packageName)
    wakeChannel.trySend(Unit)
    ensureMonitorLoopRunning()
  }

  private fun onLauncherEnteredForeground() {
    isLauncherResumed = true
    manualLaunchPkg = null
    manualLaunchAtElapsedMs = 0L
    lastRedirectPkg = null
    wakeChannel.trySend(Unit)
  }

  private fun onLauncherEnteredBackground() {
    isLauncherResumed = false
    launcherExitedAtWallMs = System.currentTimeMillis()
    wakeChannel.trySend(Unit)
    ensureMonitorLoopRunning()
  }

  private fun persistForegroundPackageIfChanged(pkg: String) {
    if (pkg == lastPersistedFgPkg) return
    lastPersistedFgPkg = pkg
    GuardPreferences.saveLastKnownForegroundPackage(this, pkg)
  }

  private fun promoteToForeground() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val channel = NotificationChannel(
          CHANNEL_ID,
          "Dumb-Phone Quota Monitor",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Keeps your social quota running without Accessibility."
          setShowBadge(false)
          enableVibration(false)
          setSound(null, null)
        }
        nm?.createNotificationChannel(channel)
      }

      val iconRes = applicationInfo.icon.takeIf { it != 0 } ?: android.R.drawable.ic_lock_idle_alarm
      val notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(iconRes)
        .setContentTitle("Dumb-Phone active")
        .setContentText("Banking-safe social quota monitoring")
        .setOngoing(true)
        .setSilent(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .build()

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        startForeground(
          NOTIF_ID,
          notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
        )
      } else {
        startForeground(NOTIF_ID, notification)
      }
    } catch (_: Exception) {
      // Defensive: never crash service if OEM restricts foreground notification
    }
  }

  private fun ensureMonitorLoopRunning() {
    if (!LauncherHelper.isUsageStatsGranted(this)) {
      stopMonitorLoop()
      return
    }
    if (monitorJob?.isActive == true) return

    var lastTickElapsedMs = SystemClock.elapsedRealtime()

    monitorJob = serviceScope.launch {
      while (isActive) {
        if (!LauncherHelper.isUsageStatsGranted(this@UsageGuardService)) {
          FloatingTimerOverlayManager.hideImmediately()
          stopSelf()
          break
        }

        if (!isScreenInteractive()) {
          if (::overlay.isInitialized) {
            overlay.hide()
          }
          // Reset elapsed anchor while screen is off so sleep time is never deducted from quota.
          lastTickElapsedMs = SystemClock.elapsedRealtime()
          withTimeoutOrNull(1500L) { wakeChannel.receive() }
          continue
        }

        // Poll on every interactive iteration (including during keyguard animation) so unlock events stay warm.
        val fg = pollForegroundPackage()

        if (isKeyguardLocked()) {
          if (::overlay.isInitialized) {
            overlay.hide()
          }
          // Reset elapsed anchor while locked so lockscreen time is never deducted from quota.
          lastTickElapsedMs = SystemClock.elapsedRealtime()
          withTimeoutOrNull(400L) { wakeChannel.receive() }
          continue
        }

        val nowElapsedMs = SystemClock.elapsedRealtime()
        val rawDelta = ((nowElapsedMs - lastTickElapsedMs) / 1000L).toInt()
        if (rawDelta >= 1) {
          lastTickElapsedMs += rawDelta * 1000L
          val deltaSec = rawDelta.coerceAtMost(MAX_DELTA_SEC)
          if (fg != null) {
            handleForegroundPackage(fg, deltaSec)
          }
        } else if (fg != null) {
          // Immediate post-unlock / app-switch wakeup: show overlay pill right away without deducting a second early.
          handleForegroundPackage(fg, deltaSec = 0)
        }

        withTimeoutOrNull(1000L) { wakeChannel.receive() }
      }
    }
  }

  private fun pollForegroundPackage(): String? {
    if (isLauncherResumed) {
      return SafetyAllowlist.SELF_PACKAGE
    }

    val usm = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
      ?: return manualLaunchPkg?.takeIf {
        SystemClock.elapsedRealtime() - manualLaunchAtElapsedMs < MANUAL_LAUNCH_GRACE_MS
      } ?: lastKnownAppPkg?.takeIf { it != SafetyAllowlist.SELF_PACKAGE }

    val nowMs = System.currentTimeMillis()
    val wallpaperPkg = currentWallpaperPackage()

    val eventCandidate = scanEventsWindow(usm, nowMs, PRIMARY_LOOKBACK_MS, wallpaperPkg)
      ?: scanEventsWindow(usm, nowMs, EXTENDED_LOOKBACK_MS, wallpaperPkg)

    var resolved = eventCandidate
    if (resolved == null || resolved == SafetyAllowlist.SELF_PACKAGE) {
      // isLauncherResumed is false, so UsageStats may not have flushed the target app's resume event yet.
      val statsFallback = queryRecentUsageStatsFallback(usm, nowMs, wallpaperPkg)
      val gracePkg = manualLaunchPkg?.takeIf {
        SystemClock.elapsedRealtime() - manualLaunchAtElapsedMs < MANUAL_LAUNCH_GRACE_MS
      }
      resolved = statsFallback
        ?: gracePkg
        ?: lastKnownAppPkg?.takeIf { it != SafetyAllowlist.SELF_PACKAGE }
    }

    if (resolved != null && resolved != SafetyAllowlist.SELF_PACKAGE) {
      lastKnownAppPkg = resolved
      persistForegroundPackageIfChanged(resolved)
    }
    return resolved
  }

  @Suppress("InlinedApi")
  private fun scanEventsWindow(
    usm: UsageStatsManager,
    nowMs: Long,
    lookbackMs: Long,
    wallpaperPkg: String?
  ): String? {
    val startMs = (nowMs - lookbackMs).coerceAtLeast(0L)
    val endMs = nowMs + 2_000L
    val activeMap = LinkedHashMap<String, String>()
    var latestResumedPkg: String? = null

    try {
      val events = usm.queryEvents(startMs, endMs) ?: return null
      val event = UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        val pkg = event.packageName ?: continue
        if (shouldIgnoreTransientPackage(pkg, wallpaperPkg)) continue

        val cls = event.className ?: ""
        val compKey = "$pkg/$cls"
        val isResume = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          event.eventType == UsageEvents.Event.ACTIVITY_RESUMED
        } else {
          @Suppress("DEPRECATION")
          event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
        }
        val isPauseOrStop = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          event.eventType == UsageEvents.Event.ACTIVITY_PAUSED ||
            event.eventType == UsageEvents.Event.ACTIVITY_STOPPED
        } else {
          @Suppress("DEPRECATION")
          event.eventType == UsageEvents.Event.MOVE_TO_BACKGROUND
        }

        when {
          isResume -> {
            activeMap.remove(compKey)
            activeMap[compKey] = pkg
            latestResumedPkg = pkg
          }
          isPauseOrStop -> {
            activeMap.remove(compKey)
          }
        }
      }
    } catch (_: Exception) {
      return null
    }

    return activeMap.values.lastOrNull() ?: latestResumedPkg
  }

  @Suppress("InlinedApi")
  private fun queryRecentUsageStatsFallback(
    usm: UsageStatsManager,
    nowMs: Long,
    wallpaperPkg: String?
  ): String? {
    return try {
      val statsList = usm.queryUsageStats(
        UsageStatsManager.INTERVAL_DAILY,
        (nowMs - USAGE_STATS_FALLBACK_WINDOW_MS).coerceAtLeast(0L),
        nowMs + 2_000L
      ) ?: return null

      var bestPkg: String? = null
      var bestTs = 0L
      val minTs = launcherExitedAtWallMs - 1_000L

      for (stat in statsList) {
        val pkg = stat.packageName ?: continue
        if (pkg == SafetyAllowlist.SELF_PACKAGE) continue
        if (shouldIgnoreTransientPackage(pkg, wallpaperPkg)) continue

        val lastTs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          maxOf(stat.lastTimeUsed, stat.lastTimeVisible)
        } else {
          stat.lastTimeUsed
        }
        if (lastTs >= minTs && nowMs - lastTs <= USAGE_STATS_MAX_STALE_MS && lastTs > bestTs) {
          bestTs = lastTs
          bestPkg = pkg
        }
      }
      bestPkg
    } catch (_: Exception) {
      null
    }
  }

  private fun handleForegroundPackage(pkg: String, deltaSec: Int) {
    // 1. Always hide overlay and skip interference for Dumb-Phone itself, critical OS apps, and sensitive banking apps.
    val sensitive = GuardPreferences.getSensitivePackages(this)
    if (pkg == SafetyAllowlist.SELF_PACKAGE ||
      SafetyAllowlist.isCriticalSystemPackage(pkg) ||
      SafetyAllowlist.isSensitiveFinancialPackage(pkg, sensitive)
    ) {
      if (pkg == SafetyAllowlist.SELF_PACKAGE) {
        lastRedirectPkg = null
      } else {
        GuardPreferences.clearBiometricUnlockIfLeft(this, pkg)
      }
      overlay.hide()
      return
    }

    GuardPreferences.clearBiometricUnlockIfLeft(this, pkg)

    // 2. Enforce optional Biometric / PIN app lock.
    if (GuardPreferences.getLockedPackages(this).contains(pkg) &&
      !GuardPreferences.isBiometricUnlocked(this, pkg)
    ) {
      overlay.hide()
      redirectWithDebounce("unlock", pkg, "biometric")
      return
    }

    // 3. Skip unguarded apps or active scheduled break.
    val guarded = GuardPreferences.getGuardedPackages(this)
    if (!guarded.contains(pkg) || GuardPreferences.isVacationActiveNow(this)) {
      overlay.hide()
      return
    }

    // 4. Enforce quota / cooldown / exception state.
    val clock = MonotonicClockGuard.readAndUpdate(this)
    GuardPreferences.ensureCurrentDay(this, clock.cumulativeElapsedMs)

    val excRemaining = GuardPreferences.getActiveExceptionRemaining(this, pkg, clock.cumulativeElapsedMs)
    if (excRemaining > 0) {
      if (deltaSec == 0) {
        overlay.showOrUpdate(excRemaining)
        return
      }
      val nextExc = GuardPreferences.decrementActiveException(this, pkg, clock.cumulativeElapsedMs, deltaSec)
      if (nextExc > 0) {
        overlay.showOrUpdate(nextExc)
      } else {
        overlay.hide()
        redirectWithDebounce("lock", pkg, "cooldown")
      }
      return
    }

    val cooldownUntil = GuardPreferences.getCooldownUntilMonoMs(this)
    if (cooldownUntil > 0L && clock.cumulativeElapsedMs < cooldownUntil) {
      overlay.hide()
      redirectWithDebounce("lock", pkg, "cooldown")
      return
    }

    val activeRemaining = GuardPreferences.getActiveSessionRemaining(this)
    if (activeRemaining > 0) {
      if (deltaSec == 0) {
        overlay.showOrUpdate(activeRemaining)
        return
      }
      val nextRemaining = GuardPreferences.decrementActiveSession(this, deltaSec, clock.cumulativeElapsedMs)
      if (nextRemaining > 0) {
        overlay.showOrUpdate(nextRemaining)
      } else {
        val cooldownMs = GuardPreferences.getCooldownDurationMs(this)
        GuardPreferences.setCooldownUntilMonoMs(this, clock.cumulativeElapsedMs + cooldownMs, pkg)
        overlay.hide()
        redirectWithDebounce("lock", pkg, "cooldown")
      }
      return
    }

    when {
      GuardPreferences.isBaseQuotaAvailable(this) -> {
        val startedRem = GuardPreferences.startAutoBaseSessionIfNeeded(this, pkg, clock.cumulativeElapsedMs)
        if (startedRem > 0) {
          if (deltaSec == 0) {
            overlay.showOrUpdate(startedRem)
          } else {
            val nextRem = GuardPreferences.decrementActiveSession(this, deltaSec, clock.cumulativeElapsedMs)
            if (nextRem > 0) {
              overlay.showOrUpdate(nextRem)
            } else {
              val cooldownMs = GuardPreferences.getCooldownDurationMs(this)
              GuardPreferences.setCooldownUntilMonoMs(this, clock.cumulativeElapsedMs + cooldownMs, pkg)
              overlay.hide()
              redirectWithDebounce("lock", pkg, "cooldown")
            }
          }
        } else {
          overlay.hide()
        }
      }
      GuardPreferences.canUseOvertime(this) -> {
        overlay.hide()
        redirectWithDebounce("lock", pkg, "cooldown")
      }
      else -> {
        overlay.hide()
        redirectWithDebounce("lock", pkg, "exhausted")
      }
    }
  }

  private fun redirectWithDebounce(route: String, pkg: String, param: String) {
    val now = System.currentTimeMillis()
    if (lastRedirectPkg == pkg && now - lastRedirectAtMs < REDIRECT_DEBOUNCE_MS) return
    if (!circuitBreaker.allowRedirect(now)) return
    lastRedirectPkg = pkg
    lastRedirectAtMs = now
    openRoute(route, pkg, param)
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
    }
  }

  private fun shouldIgnoreTransientPackage(pkg: String, wallpaperPkg: String?): Boolean {
    val lower = pkg.lowercase()
    if (TRANSIENT_SYSTEM_PACKAGES.contains(lower)) return true
    if (wallpaperPkg != null && pkg == wallpaperPkg) return true
    if (lower.contains("biometric") ||
      lower.contains(".bio.") ||
      lower.contains(".aod") ||
      lower.contains("keyguard") ||
      lower.contains("lockscreen") ||
      lower.contains("fingerprint") ||
      lower.contains("facelock") ||
      lower.contains("faceunlock")
    ) {
      return true
    }
    return isInputMethodPackage(pkg)
  }

  private fun currentWallpaperPackage(): String? {
    return try {
      WallpaperManager.getInstance(this).wallpaperInfo?.packageName
    } catch (_: Exception) {
      null
    }
  }

  private fun isInputMethodPackage(pkg: String): Boolean {
    return try {
      val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager ?: return false
      imm.enabledInputMethodList.any { it.packageName == pkg }
    } catch (_: Exception) {
      false
    }
  }

  private fun isScreenInteractive(): Boolean {
    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return pm.isInteractive
  }

  private fun isKeyguardLocked(): Boolean {
    val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?: return false
    return km.isKeyguardLocked
  }

  private fun stopMonitorLoop() {
    monitorJob?.cancel()
    monitorJob = null
    if (::overlay.isInitialized) {
      overlay.hide()
    }
  }

  override fun onDestroy() {
    if (activeInstance === this) {
      activeInstance = null
    }
    stopMonitorLoop()
    if (receiverRegistered) {
      try {
        unregisterReceiver(screenStateReceiver)
      } catch (_: Exception) {
      }
      receiverRegistered = false
    }
    serviceScope.cancel()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
