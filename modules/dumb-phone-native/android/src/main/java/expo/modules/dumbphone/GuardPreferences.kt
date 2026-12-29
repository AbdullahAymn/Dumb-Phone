package expo.modules.dumbphone

import android.content.Context
import android.content.SharedPreferences
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/**
 * Private SharedPreferences storage (OWASP M8/M9: Context.MODE_PRIVATE strictly).
 * Shared autonomously between React Native UI and Kotlin background services.
 */
object GuardPreferences {
  private const val PREFS_NAME = "dumb_phone_guard_prefs"
  private const val KEY_SNAPSHOT_JSON = "guard_snapshot_json"
  private const val KEY_DIGEST_JSON = "silent_digest_json"
  private const val KEY_BIOMETRIC_UNLOCKED_PKG = "biometric_unlocked_pkg"
  private const val KEY_BIOMETRIC_GRACE_UNTIL_MS = "biometric_grace_until_elapsed_ms"
  private const val KEY_LAST_FG_PKG = "last_known_fg_pkg"
  private const val BIOMETRIC_LAUNCH_GRACE_MS = 15_000L

  fun prefs(context: Context): SharedPreferences {
    return context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  }

  @Synchronized
  fun saveSnapshotJson(context: Context, json: String): Boolean {
    return try {
      val parsed = JSONObject(json) // validate JSON before storing
      val integrity = MonotonicClockGuard.sha256Hex(parsed.toString())
      prefs(context).edit()
        .putString(KEY_SNAPSHOT_JSON, json)
        .putString("snapshot_sha256", integrity)
        .apply()
      true
    } catch (_: Exception) {
      false
    }
  }

  fun loadSnapshotJson(context: Context): String? {
    return prefs(context).getString(KEY_SNAPSHOT_JSON, null)
  }

  fun saveLastKnownForegroundPackage(context: Context, pkg: String?) {
    val editor = prefs(context).edit()
    if (pkg.isNullOrBlank()) {
      editor.remove(KEY_LAST_FG_PKG)
    } else {
      editor.putString(KEY_LAST_FG_PKG, pkg)
    }
    editor.apply()
  }

  fun loadLastKnownForegroundPackage(context: Context): String? {
    return prefs(context).getString(KEY_LAST_FG_PKG, null)?.takeIf { it.isNotBlank() }
  }

  fun getLockedPackages(context: Context): Set<String> {
    val raw = loadSnapshotJson(context) ?: return emptySet()
    return try {
      val arr = JSONObject(raw).optJSONObject("config")?.optJSONArray("lockedPackages") ?: return emptySet()
      buildSet {
        for (i in 0 until arr.length()) {
          val pkg = arr.optString(i)
          if (pkg.isNotBlank() && !SafetyAllowlist.isCriticalSystemPackage(pkg)) {
            add(pkg)
          }
        }
      }
    } catch (_: Exception) {
      emptySet()
    }
  }

  fun markBiometricUnlocked(context: Context, pkg: String) {
    prefs(context).edit()
      .putString(KEY_BIOMETRIC_UNLOCKED_PKG, pkg)
      .putLong(KEY_BIOMETRIC_GRACE_UNTIL_MS, SystemClock.elapsedRealtime() + BIOMETRIC_LAUNCH_GRACE_MS)
      .apply()
  }

  fun isBiometricUnlocked(context: Context, pkg: String): Boolean {
    return prefs(context).getString(KEY_BIOMETRIC_UNLOCKED_PKG, null) == pkg
  }

  fun clearBiometricUnlockIfLeft(context: Context, currentFgPkg: String?) {
    val p = prefs(context)
    val unlockedPkg = p.getString(KEY_BIOMETRIC_UNLOCKED_PKG, null) ?: return
    if (currentFgPkg == unlockedPkg) return
    val graceUntil = p.getLong(KEY_BIOMETRIC_GRACE_UNTIL_MS, 0L)
    if (SystemClock.elapsedRealtime() > graceUntil) {
      clearBiometricUnlock(context)
    }
  }

  fun clearBiometricUnlock(context: Context) {
    prefs(context).edit()
      .remove(KEY_BIOMETRIC_UNLOCKED_PKG)
      .remove(KEY_BIOMETRIC_GRACE_UNTIL_MS)
      .apply()
  }

  private fun computeEffectiveDayKey(resetHour: Int, nowWallMs: Long = System.currentTimeMillis()): String {
    val cal = Calendar.getInstance()
    cal.timeInMillis = nowWallMs
    if (cal.get(Calendar.HOUR_OF_DAY) < resetHour) {
      cal.add(Calendar.DAY_OF_YEAR, -1)
    }
    return String.format(
      Locale.US,
      "%04d-%02d-%02d",
      cal.get(Calendar.YEAR),
      cal.get(Calendar.MONTH) + 1,
      cal.get(Calendar.DAY_OF_MONTH)
    )
  }

  private fun ensureCurrentDayOnRoot(root: JSONObject, nowMonoMs: Long): Boolean {
    val cfg = root.optJSONObject("config") ?: return false
    val runtime = root.optJSONObject("runtime") ?: return false
    val resetHour = cfg.optInt("dayResetHour", 4)
    val effectiveDay = computeEffectiveDayKey(resetHour)
    var changed = false

    if (!runtime.isNull("cooldownUntilMonoMs")) {
      val until = runtime.optLong("cooldownUntilMonoMs", 0L)
      if (until > 0L && nowMonoMs >= until) {
        runtime.put("cooldownUntilMonoMs", JSONObject.NULL)
        changed = true
      }
    }

    if (runtime.optString("dayKey", "") != effectiveDay) {
      runtime.put("dayKey", effectiveDay)
      runtime.put("baseQuotaRemainingSeconds", cfg.optInt("baseQuotaSeconds", 900))
      runtime.put("overtimeBurstsUsedToday", 0)
      val active = runtime.optJSONObject("activeSession")
      if (active != null && active.optString("kind") != "exception") {
        runtime.put("activeSession", JSONObject.NULL)
      }
      changed = true
    }
    return changed
  }

  @Synchronized
  fun ensureCurrentDay(context: Context, nowMonoMs: Long = MonotonicClockGuard.readAndUpdate(context).cumulativeElapsedMs) {
    val raw = loadSnapshotJson(context) ?: return
    try {
      val root = JSONObject(raw)
      if (ensureCurrentDayOnRoot(root, nowMonoMs)) {
        saveSnapshotJson(context, root.toString())
      }
    } catch (_: Exception) {
    }
  }

  fun isBankingSafeModeEnabled(context: Context): Boolean {
    val raw = loadSnapshotJson(context) ?: return true
    return try {
      JSONObject(raw).optJSONObject("config")?.optBoolean("bankingSafeMode", true) ?: true
    } catch (_: Exception) {
      true
    }
  }

  fun getSensitivePackages(context: Context): Set<String> {
    val out = mutableSetOf<String>()
    out.addAll(SafetyAllowlist.DEFAULT_SENSITIVE_PACKAGES)
    val raw = loadSnapshotJson(context) ?: return out
    return try {
      val arr = JSONObject(raw).optJSONObject("config")?.optJSONArray("sensitivePackages") ?: return out
      for (i in 0 until arr.length()) {
        val pkg = arr.optString(i).trim().lowercase()
        if (pkg.isNotBlank()) out.add(pkg)
      }
      out
    } catch (_: Exception) {
      out
    }
  }

  fun getGuardedPackages(context: Context): Set<String> {
    val raw = loadSnapshotJson(context) ?: return emptySet()
    val sensitive = getSensitivePackages(context)
    return try {
      val arr = JSONObject(raw).optJSONObject("config")?.optJSONArray("guardedPackages") ?: return emptySet()
      buildSet {
        for (i in 0 until arr.length()) {
          val pkg = arr.optString(i)
          if (pkg.isNotBlank() &&
            !SafetyAllowlist.isCriticalSystemPackage(pkg) &&
            !SafetyAllowlist.isSensitiveFinancialPackage(pkg, sensitive)
          ) {
            add(pkg)
          }
        }
      }
    } catch (_: Exception) {
      emptySet()
    }
  }

  fun isShortsBlockerEnabled(context: Context): Boolean {
    val raw = loadSnapshotJson(context) ?: return true
    return try {
      JSONObject(raw).optJSONObject("config")?.optBoolean("shortsBlockerEnabled", true) ?: true
    } catch (_: Exception) {
      true
    }
  }

  fun isNotificationShieldEnabled(context: Context): Boolean {
    val raw = loadSnapshotJson(context) ?: return true
    return try {
      JSONObject(raw).optJSONObject("config")?.optBoolean("notificationShieldEnabled", true) ?: true
    } catch (_: Exception) {
      true
    }
  }

  fun isVacationActiveNow(context: Context, nowWallMs: Long = System.currentTimeMillis()): Boolean {
    val raw = loadSnapshotJson(context) ?: return false
    return try {
      val vac = JSONObject(raw).optJSONObject("upcomingVacation") ?: return false
      if (vac.optBoolean("cancelled", false)) return false
      val start = vac.optLong("startWallTimeMs", 0L)
      val end = vac.optLong("endWallTimeMs", 0L)
      nowWallMs in start until end
    } catch (_: Exception) {
      false
    }
  }

  fun getCooldownDurationMs(context: Context): Long {
    val raw = loadSnapshotJson(context) ?: return 20L * 60L * 1000L
    return try {
      val secs = JSONObject(raw).optJSONObject("config")?.optLong("cooldownSeconds", 1200L) ?: 1200L
      secs.coerceAtLeast(60L) * 1000L
    } catch (_: Exception) {
      20L * 60L * 1000L
    }
  }

  fun isBaseQuotaAvailable(context: Context): Boolean {
    val raw = loadSnapshotJson(context) ?: return true
    return try {
      val runtime = JSONObject(raw).optJSONObject("runtime") ?: return true
      runtime.optInt("baseQuotaRemainingSeconds", 0) > 0
    } catch (_: Exception) {
      true
    }
  }

  fun canUseOvertime(context: Context): Boolean {
    val raw = loadSnapshotJson(context) ?: return false
    return try {
      val root = JSONObject(raw)
      val cfg = root.optJSONObject("config") ?: return false
      if (cfg.optBoolean("overtimeUncapped", false)) return true
      val maxBursts = cfg.optInt("maxOvertimeBursts", 3)
      val used = root.optJSONObject("runtime")?.optInt("overtimeBurstsUsedToday", 0) ?: 0
      used < maxBursts
    } catch (_: Exception) {
      false
    }
  }

  fun getActiveExceptionRemaining(context: Context, pkg: String, nowMonoMs: Long): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val rec = JSONObject(raw).optJSONObject("exceptions")?.optJSONObject(pkg) ?: return 0
      val windowEnd = rec.optLong("expiresAtWindowMonoMs", 0L)
      val remaining = rec.optInt("remainingActiveSeconds", 0)
      if (nowMonoMs < windowEnd && remaining > 0) remaining else 0
    } catch (_: Exception) {
      0
    }
  }

  @Synchronized
  fun decrementActiveException(
    context: Context,
    pkg: String,
    nowMonoMs: Long,
    deltaSeconds: Int = 1
  ): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val root = JSONObject(raw)
      ensureCurrentDayOnRoot(root, nowMonoMs)
      val rec = root.optJSONObject("exceptions")?.optJSONObject(pkg) ?: return 0
      val windowEnd = rec.optLong("expiresAtWindowMonoMs", 0L)
      val step = deltaSeconds.coerceAtLeast(1)
      val next = if (nowMonoMs >= windowEnd) {
        0
      } else {
        (rec.optInt("remainingActiveSeconds", 0) - step).coerceAtLeast(0)
      }
      rec.put("remainingActiveSeconds", next)
      saveSnapshotJson(context, root.toString())
      next
    } catch (_: Exception) {
      0
    }
  }

  fun getCooldownUntilMonoMs(context: Context): Long {
    val raw = loadSnapshotJson(context) ?: return 0L
    return try {
      val runtime = JSONObject(raw).optJSONObject("runtime") ?: return 0L
      if (runtime.isNull("cooldownUntilMonoMs")) 0L else runtime.optLong("cooldownUntilMonoMs", 0L)
    } catch (_: Exception) {
      0L
    }
  }

  @Synchronized
  fun setCooldownUntilMonoMs(context: Context, untilMonoMs: Long, pkg: String) {
    val raw = loadSnapshotJson(context) ?: return
    try {
      val root = JSONObject(raw)
      val runtime = root.optJSONObject("runtime") ?: return
      runtime.put("cooldownUntilMonoMs", untilMonoMs)
      runtime.put("lastHardCloseAtWallMs", System.currentTimeMillis())
      runtime.put("lastHardClosePackage", pkg)
      runtime.put("activeSession", JSONObject.NULL)
      saveSnapshotJson(context, root.toString())
    } catch (_: Exception) {
      // Defensive: never crash AccessibilityService on corrupted state
    }
  }

  fun getActiveSessionRemaining(context: Context): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val runtime = JSONObject(raw).optJSONObject("runtime") ?: return 0
      val session = runtime.optJSONObject("activeSession") ?: return 0
      session.optInt("remainingSeconds", 0)
    } catch (_: Exception) {
      0
    }
  }

  @Synchronized
  fun startAutoBaseSessionIfNeeded(context: Context, pkg: String, nowMonoMs: Long): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val root = JSONObject(raw)
      val changed = ensureCurrentDayOnRoot(root, nowMonoMs)
      val runtime = root.optJSONObject("runtime") ?: return 0

      if (!runtime.isNull("cooldownUntilMonoMs")) {
        val until = runtime.optLong("cooldownUntilMonoMs", 0L)
        if (until > 0L && nowMonoMs < until) {
          if (changed) saveSnapshotJson(context, root.toString())
          return 0
        }
      }

      val existing = runtime.optJSONObject("activeSession")
      val existingRem = existing?.optInt("remainingSeconds", 0) ?: 0
      if (existing != null && existingRem > 0) {
        if (changed) saveSnapshotJson(context, root.toString())
        return existingRem
      }

      val baseRem = runtime.optInt("baseQuotaRemainingSeconds", 0)
      if (baseRem <= 0) {
        if (changed) saveSnapshotJson(context, root.toString())
        return 0
      }

      val session = JSONObject()
        .put("kind", "base")
        .put("packageName", pkg)
        .put("remainingSeconds", baseRem)
        .put("startedAtMonoMs", nowMonoMs)
      runtime.put("activeSession", session)
      saveSnapshotJson(context, root.toString())
      baseRem
    } catch (_: Exception) {
      0
    }
  }

  @Synchronized
  fun decrementActiveSession(
    context: Context,
    deltaSeconds: Int = 1,
    nowMonoMs: Long = MonotonicClockGuard.readAndUpdate(context).cumulativeElapsedMs
  ): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val root = JSONObject(raw)
      ensureCurrentDayOnRoot(root, nowMonoMs)
      val runtime = root.optJSONObject("runtime") ?: return 0
      val session = runtime.optJSONObject("activeSession") ?: return 0
      val step = deltaSeconds.coerceAtLeast(1)
      val next = (session.optInt("remainingSeconds", 0) - step).coerceAtLeast(0)
      session.put("remainingSeconds", next)
      if (session.optString("kind") == "base") {
        runtime.put("baseQuotaRemainingSeconds", next)
      }
      saveSnapshotJson(context, root.toString())
      next
    } catch (_: Exception) {
      0
    }
  }

  fun appendDigestNotification(
    context: Context,
    id: String,
    packageName: String,
    appLabel: String,
    title: String,
    text: String,
    postedAtWallMs: Long
  ) {
    val p = prefs(context)
    val cutoff = System.currentTimeMillis() - SafetyAllowlist.DIGEST_RETENTION_MS
    val existing = try {
      JSONArray(p.getString(KEY_DIGEST_JSON, "[]"))
    } catch (_: Exception) {
      JSONArray()
    }

    val entry = JSONObject()
      .put("id", id)
      .put("packageName", packageName)
      .put("appLabel", appLabel)
      .put("title", SafetyAllowlist.truncateDigestText(title))
      .put("text", SafetyAllowlist.truncateDigestText(text))
      .put("postedAtWallMs", postedAtWallMs)

    val out = JSONArray()
    out.put(entry)
    for (i in 0 until existing.length()) {
      if (out.length() >= SafetyAllowlist.DIGEST_MAX_ITEMS) break
      val item = existing.optJSONObject(i) ?: continue
      if (item.optLong("postedAtWallMs", 0L) >= cutoff) {
        out.put(item)
      }
    }
    p.edit().putString(KEY_DIGEST_JSON, out.toString()).apply()
  }

  fun loadDigestJson(context: Context): String {
    return prefs(context).getString(KEY_DIGEST_JSON, "[]") ?: "[]"
  }

  fun clearDigest(context: Context) {
    prefs(context).edit().putString(KEY_DIGEST_JSON, "[]").apply()
  }

  fun wipeAllData(context: Context) {
    prefs(context).edit().clear().apply()
  }
}
