package expo.modules.dumbphone

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import java.security.MessageDigest

data class ClockStatus(
  val wallTimeMs: Long,
  val elapsedRealtimeMs: Long,
  val bootCount: Int,
  val cumulativeElapsedMs: Long,
  val tamperSuspected: Boolean
)

/**
 * Tamper-resistant monotonic clock anchor using SystemClock.elapsedRealtime()
 * and Settings.Global.BOOT_COUNT. Ignores manual wall-clock jumps within a boot.
 */
object MonotonicClockGuard {
  private const val MAX_REBOOT_JUMP_MS = 7L * 24L * 60L * 60L * 1000L

  fun readBootCount(context: Context): Int {
    return try {
      Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)
    } catch (_: Exception) {
      0
    }
  }

  fun readAndUpdate(context: Context): ClockStatus {
    val prefs = GuardPreferences.prefs(context)
    val nowWall = System.currentTimeMillis()
    val nowElapsed = SystemClock.elapsedRealtime()
    val bootCount = readBootCount(context)

    if (!prefs.contains("anchor_wall_ms")) {
      prefs.edit()
        .putLong("anchor_wall_ms", nowWall)
        .putLong("anchor_elapsed_ms", nowElapsed)
        .putInt("anchor_boot_count", bootCount)
        .putLong("anchor_cumulative_ms", nowElapsed)
        .putBoolean("clock_tamper_suspected", false)
        .apply()
      return ClockStatus(nowWall, nowElapsed, bootCount, nowElapsed, false)
    }

    val anchorWall = prefs.getLong("anchor_wall_ms", nowWall)
    val anchorElapsed = prefs.getLong("anchor_elapsed_ms", nowElapsed)
    val anchorBoot = prefs.getInt("anchor_boot_count", bootCount)
    val anchorCum = prefs.getLong("anchor_cumulative_ms", nowElapsed)

    if (bootCount == anchorBoot && nowElapsed >= anchorElapsed) {
      val nextCum = anchorCum + (nowElapsed - anchorElapsed)
      prefs.edit()
        .putLong("anchor_wall_ms", nowWall)
        .putLong("anchor_elapsed_ms", nowElapsed)
        .putLong("anchor_cumulative_ms", nextCum)
        .putBoolean("clock_tamper_suspected", false)
        .apply()
      return ClockStatus(nowWall, nowElapsed, bootCount, nextCum, false)
    }

    val wallDelta = nowWall - anchorWall
    val tamper = wallDelta < 0L || wallDelta > MAX_REBOOT_JUMP_MS
    if (tamper) {
      prefs.edit().putBoolean("clock_tamper_suspected", true).apply()
      return ClockStatus(nowWall, nowElapsed, bootCount, anchorCum, true)
    }

    val nextCum = anchorCum + wallDelta
    prefs.edit()
      .putLong("anchor_wall_ms", nowWall)
      .putLong("anchor_elapsed_ms", nowElapsed)
      .putInt("anchor_boot_count", bootCount)
      .putLong("anchor_cumulative_ms", nextCum)
      .putBoolean("clock_tamper_suspected", false)
      .apply()
    return ClockStatus(nowWall, nowElapsed, bootCount, nextCum, false)
  }

  /**
   * Standard SHA-256 hex digest (OWASP M10 — zero custom ciphers, zero static secrets).
   */
  fun sha256Hex(input: String): String {
    val bytes = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return bytes.joinToString("") { "%02x".format(it) }
  }
}
