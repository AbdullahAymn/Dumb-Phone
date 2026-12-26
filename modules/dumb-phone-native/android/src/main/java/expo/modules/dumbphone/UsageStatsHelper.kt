package expo.modules.dumbphone

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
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

    val activeStartByPkg = mutableMapOf<String, Long>()
    val foregroundMsByPkg = mutableMapOf<String, Long>()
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
            foregroundMsByPkg[pkg] = (foregroundMsByPkg[pkg] ?: 0L) + (event.timeStamp - started)
          }
        }
      }
    }

    for ((pkg, started) in activeStartByPkg) {
      if (nowMs > started) {
        foregroundMsByPkg[pkg] = (foregroundMsByPkg[pkg] ?: 0L) + (nowMs - started)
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
