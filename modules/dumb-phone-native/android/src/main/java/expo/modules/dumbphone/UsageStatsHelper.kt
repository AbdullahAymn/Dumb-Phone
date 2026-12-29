package expo.modules.dumbphone

import android.app.KeyguardManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import java.util.Calendar

data class PackageUsage(
  val packageName: String,
  val label: String,
  val usedSeconds: Int
)

/**
 * Reconstructs exact foreground screen time and per-app breakdown starting
 * from the configured daily reset boundary (default 04:00 AM local time).
 */
object UsageStatsHelper {
  fun getEffectiveDayStartMs(resetHour: Int): Long {
    val cal = Calendar.getInstance()
    if (cal.get(Calendar.HOUR_OF_DAY) < resetHour) {
      cal.add(Calendar.DAY_OF_YEAR, -1)
    }
    cal.set(Calendar.HOUR_OF_DAY, resetHour)
    cal.set(Calendar.MINUTE, 0)
    cal.set(Calendar.SECOND, 0)
    cal.set(Calendar.MILLISECOND, 0)
    return cal.timeInMillis
  }

  @Suppress("InlinedApi")
  fun getTodayUsageBreakdown(context: Context, resetHour: Int): Pair<Int, List<PackageUsage>> {
    if (!LauncherHelper.isUsageStatsGranted(context)) return Pair(0, emptyList())
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
      ?: return Pair(0, emptyList())

    val startMs = getEffectiveDayStartMs(resetHour)
    val nowMs = System.currentTimeMillis()
    val events = try {
      usm.queryEvents(startMs, nowMs)
    } catch (_: Exception) {
      return Pair(0, emptyList())
    }

    val activeClassesByPkg = mutableMapOf<String, MutableSet<String>>()
    val activeStartByPkg = mutableMapOf<String, Long>()
    val foregroundMsByPkg = mutableMapOf<String, Long>()
    val event = UsageEvents.Event()
    val ignoredPackages = setOf(
      "android",
      "com.android.systemui",
      "com.android.keyguard",
      "com.miui.fashiongallery",
      "com.heytap.pictorial",
      "com.samsung.android.dynamiclock"
    )

    while (events.hasNextEvent()) {
      events.getNextEvent(event)

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
        (event.eventType == UsageEvents.Event.SCREEN_NON_INTERACTIVE ||
          event.eventType == UsageEvents.Event.KEYGUARD_SHOWN)
      ) {
        for ((activePkg, started) in activeStartByPkg) {
          if (event.timeStamp > started) {
            foregroundMsByPkg[activePkg] =
              (foregroundMsByPkg[activePkg] ?: 0L) + (event.timeStamp - started)
          }
        }
        activeClassesByPkg.clear()
        activeStartByPkg.clear()
        continue
      }

      val pkg = event.packageName ?: continue
      if (pkg == context.packageName) continue
      val lower = pkg.lowercase()
      if (ignoredPackages.contains(lower) || lower.contains(".aod") || lower.contains(".biometrics")) {
        continue
      }

      val cls = event.className ?: ""

      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          val set = activeClassesByPkg.getOrPut(pkg) { mutableSetOf() }
          set.add(cls)
          if (!activeStartByPkg.containsKey(pkg)) {
            activeStartByPkg[pkg] = event.timeStamp
          }
        }
        UsageEvents.Event.ACTIVITY_PAUSED,
        UsageEvents.Event.ACTIVITY_STOPPED -> {
          val set = activeClassesByPkg[pkg]
          if (set != null) {
            set.remove(cls)
            if (set.isEmpty()) {
              activeClassesByPkg.remove(pkg)
              val started = activeStartByPkg.remove(pkg)
              if (started != null && event.timeStamp > started) {
                foregroundMsByPkg[pkg] =
                  (foregroundMsByPkg[pkg] ?: 0L) + (event.timeStamp - started)
              }
            }
          }
        }
      }
    }

    val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
    val keyguardManager = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
    val isActiveNow = (powerManager?.isInteractive == true) && (keyguardManager?.isKeyguardLocked == false)
    if (isActiveNow) {
      for ((pkg, started) in activeStartByPkg) {
        if (nowMs > started) {
          foregroundMsByPkg[pkg] = (foregroundMsByPkg[pkg] ?: 0L) + (nowMs - started)
        }
      }
    }

    val pm = context.packageManager
    var totalSeconds = 0
    val items = mutableListOf<PackageUsage>()

    for ((pkg, ms) in foregroundMsByPkg) {
      val secs = (ms / 1000L).toInt()
      if (secs < 1) continue
      totalSeconds += secs
      val label = try {
        val info = pm.getApplicationInfo(pkg, 0)
        pm.getApplicationLabel(info).toString()
      } catch (_: Exception) {
        pkg.substringAfterLast('.')
      }
      items.add(PackageUsage(packageName = pkg, label = label, usedSeconds = secs))
    }

    items.sortByDescending { it.usedSeconds }
    return Pair(totalSeconds, items)
  }

  fun getTodayScreenTimeMinutes(context: Context, resetHour: Int): Int {
    val (totalSeconds, _) = getTodayUsageBreakdown(context, resetHour)
    return totalSeconds / 60
  }
}
