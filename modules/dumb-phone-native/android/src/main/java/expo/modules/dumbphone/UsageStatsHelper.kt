package expo.modules.dumbphone

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import java.util.Calendar

/**
 * Reconstructs exact foreground screen time starting from the configured
 * daily reset boundary (default 04:00 AM local time).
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
  fun getTodayScreenTimeMinutes(context: Context, resetHour: Int): Int {
    if (!LauncherHelper.isUsageStatsGranted(context)) return 0
    val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
      ?: return 0

    val startMs = getEffectiveDayStartMs(resetHour)
    val nowMs = System.currentTimeMillis()
    val events = try {
      usm.queryEvents(startMs, nowMs)
    } catch (_: Exception) {
      return 0
    }

    val activeStartByPkg = mutableMapOf<String, Long>()
    var totalForegroundMs = 0L
    val event = UsageEvents.Event()

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      if (pkg == context.packageName) continue

      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          activeStartByPkg[pkg] = event.timeStamp
        }
        UsageEvents.Event.ACTIVITY_PAUSED,
        UsageEvents.Event.ACTIVITY_STOPPED -> {
          val started = activeStartByPkg.remove(pkg) ?: continue
          if (event.timeStamp > started) {
            totalForegroundMs += (event.timeStamp - started)
          }
        }
      }
    }

    for ((_, started) in activeStartByPkg) {
      if (nowMs > started) {
        totalForegroundMs += (nowMs - started)
      }
    }

    return (totalForegroundMs / 60_000L).toInt()
  }
}
