package expo.modules.dumbphone

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Private SharedPreferences storage (OWASP M8/M9: Context.MODE_PRIVATE strictly).
 * Shared autonomously between React Native UI and Kotlin background services.
 */
object GuardPreferences {
  private const val PREFS_NAME = "dumb_phone_guard_prefs"
  private const val KEY_SNAPSHOT_JSON = "guard_snapshot_json"
  private const val KEY_DIGEST_JSON = "silent_digest_json"

  fun prefs(context: Context): SharedPreferences {
    return context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
  }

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

  fun getGuardedPackages(context: Context): Set<String> {
    val raw = loadSnapshotJson(context) ?: return emptySet()
    return try {
      val arr = JSONObject(raw).optJSONObject("config")?.optJSONArray("guardedPackages") ?: return emptySet()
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

  fun decrementActiveException(context: Context, pkg: String, nowMonoMs: Long): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val root = JSONObject(raw)
      val rec = root.optJSONObject("exceptions")?.optJSONObject(pkg) ?: return 0
      val windowEnd = rec.optLong("expiresAtWindowMonoMs", 0L)
      val next = if (nowMonoMs >= windowEnd) {
        0
      } else {
        (rec.optInt("remainingActiveSeconds", 0) - 1).coerceAtLeast(0)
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

  fun decrementActiveSession(context: Context): Int {
    val raw = loadSnapshotJson(context) ?: return 0
    return try {
      val root = JSONObject(raw)
      val runtime = root.optJSONObject("runtime") ?: return 0
      val session = runtime.optJSONObject("activeSession") ?: return 0
      val next = (session.optInt("remainingSeconds", 0) - 1).coerceAtLeast(0)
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
