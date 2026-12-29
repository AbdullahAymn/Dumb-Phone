package expo.modules.dumbphone

import android.app.Notification
import android.service.notification.StatusBarNotification
import java.util.regex.Pattern

/**
 * Immutable Phone-Safety ("No Hurt for the Phone") guards in Kotlin.
 * Mirrors `src/engine/safetyAllowlist.ts`.
 */
object SafetyAllowlist {
  const val SELF_PACKAGE = "com.abdullahaymn.dumbphone"

  val CRITICAL_SYSTEM_PACKAGES: Set<String> = setOf(
    SELF_PACKAGE,
    "com.android.dialer",
    "com.google.android.dialer",
    "com.samsung.android.dialer",
    "com.android.incallui",
    "com.android.phone",
    "com.android.server.telecom",
    "com.android.emergency",
    "com.android.settings",
    "com.google.android.permissioncontroller",
    "com.android.permissioncontroller",
    "com.google.android.packageinstaller",
    "com.android.packageinstaller",
    "com.android.systemui"
  )

  val DEFAULT_SENSITIVE_PACKAGES: Set<String> = setOf(
    "com.egyptianbanks.instapay",
    "com.fawry.myfawry",
    "com.emeint.android.mwallet",
    "com.vodafone.ana",
    "com.nbe.alahlymobile",
    "com.nbe.ahlynet",
    "com.banquemisr.bm.mobilebanking",
    "com.banquemisr.bmwallet",
    "com.cib.cibmobilebanking",
    "eg.com.cib.smartwallet",
    "com.qnb.alahli",
    "com.valu.consumer",
    "com.telda.app",
    "com.klivvr.consumer",
    "com.alexbank.mobilebanking",
    "com.etisalat.ewallet",
    "com.orange.cash",
    "com.te.wewallet",
    "com.google.android.apps.walletnfcrel",
    "com.paypal.android.p2pmobile",
    "com.revolut.revolut",
    "com.wise.android"
  )

  private val PRESERVED_CATEGORIES: Set<String> = setOf(
    Notification.CATEGORY_CALL,
    Notification.CATEGORY_ALARM,
    Notification.CATEGORY_SYSTEM
  )

  private val OTP_KEYWORD_PATTERN: Pattern = Pattern.compile(
    "\\b(?:otp|verification|verify|passcode|security code|one[- ]time|2fa|two[- ]factor|login code|auth code|code is)\\b|(?:كود|تحقق|رمز)",
    Pattern.CASE_INSENSITIVE
  )

  private val OTP_DIGIT_PATTERN: Pattern = Pattern.compile("\\b\\d{4,8}\\b")

  const val DIGEST_MAX_ITEMS = 200
  const val DIGEST_MAX_PREVIEW_CHARS = 240
  const val DIGEST_RETENTION_MS = 7L * 24L * 60L * 60L * 1000L

  fun isCriticalSystemPackage(packageName: String): Boolean {
    return CRITICAL_SYSTEM_PACKAGES.contains(packageName.trim().lowercase())
  }

  fun isSensitiveFinancialPackage(
    packageName: String,
    customSensitive: Set<String> = emptySet()
  ): Boolean {
    val clean = packageName.trim().lowercase()
    if (clean.isEmpty()) return false
    if (DEFAULT_SENSITIVE_PACKAGES.contains(clean)) return true
    if (customSensitive.any { it.trim().lowercase() == clean }) return true
    return clean.contains("instapay") ||
      clean.contains("mobilebanking") ||
      clean.contains(".mwallet") ||
      clean.contains(".smartwallet")
  }

  fun isCriticalOrOtpNotification(sbn: StatusBarNotification, title: String, text: String): Boolean {
    val notification = sbn.notification ?: return true
    if (sbn.isOngoing) return true
    val cat = notification.category
    if (cat != null && PRESERVED_CATEGORIES.contains(cat)) return true
    val combined = "$title $text"
    return OTP_KEYWORD_PATTERN.matcher(combined).find() &&
      OTP_DIGIT_PATTERN.matcher(combined).find()
  }

  fun truncateDigestText(raw: String): String {
    val clean = raw.replace(Regex("[\\r\\n\\t]+"), " ").trim()
    return if (clean.length <= DIGEST_MAX_PREVIEW_CHARS) clean
    else clean.take(DIGEST_MAX_PREVIEW_CHARS - 1) + "…"
  }
}

/**
 * Anti-Loop Redirect Circuit Breaker: caps automated HARD_CLOSE redirects
 * at 3 within 5,000ms, pausing enforcement for 10,000ms during event storms.
 */
class RedirectCircuitBreaker(
  private val maxRedirects: Int = 3,
  private val windowMs: Long = 5_000L,
  private val pauseMs: Long = 10_000L
) {
  private val timestamps = ArrayDeque<Long>()
  private var pausedUntilMs: Long = 0L

  @Synchronized
  fun allowRedirect(nowMs: Long): Boolean {
    if (nowMs < pausedUntilMs) return false
    while (timestamps.isNotEmpty() && nowMs - timestamps.first() >= windowMs) {
      timestamps.removeFirst()
    }
    if (timestamps.size >= maxRedirects) {
      pausedUntilMs = nowMs + pauseMs
      timestamps.clear()
      return false
    }
    timestamps.addLast(nowMs)
    return true
  }

  @Synchronized
  fun reset() {
    timestamps.clear()
    pausedUntilMs = 0L
  }
}
