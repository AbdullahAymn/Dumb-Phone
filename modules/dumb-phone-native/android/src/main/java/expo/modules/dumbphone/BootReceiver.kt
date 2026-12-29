package expo.modules.dumbphone

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Re-anchors MonotonicClockGuard across reboots, package upgrades, and manual time edits.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED -> {
        MonotonicClockGuard.readAndUpdate(context)
        UsageGuardService.syncServiceState(context)
      }
      Intent.ACTION_LOCKED_BOOT_COMPLETED -> {
        MonotonicClockGuard.readAndUpdate(context)
      }
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED -> {
        MonotonicClockGuard.readAndUpdate(context)
        UsageGuardService.syncServiceState(context)
      }
    }
  }
}
