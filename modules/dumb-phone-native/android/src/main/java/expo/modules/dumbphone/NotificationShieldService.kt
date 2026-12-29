package expo.modules.dumbphone

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Mutes noisy social notifications and batches them into a quiet local text digest.
 * Phone-Safety Invariant: NEVER suppresses calls, alarms, system alerts, ongoing notices,
 * or messages containing OTP / 2FA verification codes.
 */
class NotificationShieldService : NotificationListenerService() {
  override fun onListenerConnected() {
    super.onListenerConnected()
    UsageGuardService.syncServiceState(this)
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    UsageGuardService.syncServiceState(this)
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (SafetyAllowlist.isCriticalSystemPackage(pkg)) return
    if (SafetyAllowlist.isSensitiveFinancialPackage(pkg, GuardPreferences.getSensitivePackages(this))) return
    if (!GuardPreferences.isNotificationShieldEnabled(this)) return
    if (GuardPreferences.isVacationActiveNow(this)) return

    val guarded = GuardPreferences.getGuardedPackages(this)
    if (!guarded.contains(pkg)) return

    val extras = sbn.notification?.extras
    val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
    val text = extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""

    if (SafetyAllowlist.isCriticalOrOtpNotification(sbn, title, text)) {
      return
    }

    val appLabel = try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString()
    } catch (_: Exception) {
      pkg
    }

    GuardPreferences.appendDigestNotification(
      context = this,
      id = "${sbn.key}_${sbn.postTime}",
      packageName = pkg,
      appLabel = appLabel,
      title = title,
      text = text,
      postedAtWallMs = sbn.postTime
    )

    try {
      cancelNotification(sbn.key)
    } catch (_: Exception) {
      // Defensive: notification may have already been dismissed by OS
    }
  }
}
