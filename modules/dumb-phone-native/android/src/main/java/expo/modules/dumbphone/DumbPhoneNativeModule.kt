package expo.modules.dumbphone

import android.content.Context
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

class DumbPhoneNativeModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("DumbPhoneNative")

    OnActivityEntersForeground {
      UsageGuardService.notifyLauncherForeground(ctx)
    }

    OnActivityEntersBackground {
      UsageGuardService.notifyLauncherBackground(ctx)
    }

    OnActivityResult { _, payload ->
      BiometricAuthHelper.onActivityResult(ctx, payload.requestCode, payload.resultCode)
    }

    AsyncFunction("getInstalledApps") {
      LauncherHelper.getInstalledApps(ctx).map { app ->
        mapOf<String, Any?>(
          "packageName" to app.packageName,
          "label" to app.label,
          "componentName" to app.componentName,
          "profileTag" to app.profileTag,
          "isSystem" to app.isSystem
        )
      }
    }

    AsyncFunction("launchApp") { packageName: String, profileTag: String? ->
      LauncherHelper.launchApp(ctx, packageName, profileTag, appContext.currentActivity)
    }

    AsyncFunction("isDeviceSecure") {
      BiometricAuthHelper.isDeviceSecure(ctx)
    }

    AsyncFunction("authenticateBiometric") { packageName: String, title: String, subtitle: String, promise: Promise ->
      BiometricAuthHelper.authenticate(appContext.currentActivity, ctx, packageName, title, subtitle, promise)
    }

    AsyncFunction("openDialer") {
      LauncherHelper.openDialer(ctx)
    }

    AsyncFunction("openCamera") {
      LauncherHelper.openCamera(ctx)
    }

    AsyncFunction("getDockIcons") {
      LauncherHelper.getDockIcons(ctx)
    }

    AsyncFunction("openSystemSettings") {
      LauncherHelper.openSystemSettings(ctx)
    }

    AsyncFunction("openDefaultHomeSettings") {
      LauncherHelper.requestDefaultHomeRole(appContext.currentActivity, ctx)
    }

    AsyncFunction("openHomeSettingsPage") {
      LauncherHelper.openHomeSettingsPage(ctx)
    }

    AsyncFunction("openAppDetailsSettings") {
      LauncherHelper.openAppDetailsSettings(ctx)
    }

    AsyncFunction("openAccessibilitySettings") {
      LauncherHelper.openAccessibilitySettings(ctx)
    }

    AsyncFunction("openUsageAccessSettings") {
      LauncherHelper.openUsageAccessSettings(ctx)
    }

    AsyncFunction("openOverlaySettings") {
      LauncherHelper.openOverlaySettings(ctx)
    }

    AsyncFunction("openNotificationListenerSettings") {
      LauncherHelper.openNotificationListenerSettings(ctx)
    }

    AsyncFunction("openDeveloperOptionsSettings") {
      LauncherHelper.openDeveloperOptionsSettings(ctx)
    }

    AsyncFunction("disableAccessibilityService") {
      LauncherHelper.disableAccessibilityService(ctx)
    }

    AsyncFunction("syncGuardServices") {
      LauncherHelper.syncGuardServices(ctx)
    }

    AsyncFunction("requestIgnoreBatteryOptimizations") {
      LauncherHelper.requestIgnoreBatteryOptimizations(ctx)
    }

    AsyncFunction("getPermissionStatus") {
      mapOf<String, Any?>(
        "isDefaultHome" to LauncherHelper.isDefaultHome(ctx),
        "usageStatsGranted" to LauncherHelper.isUsageStatsGranted(ctx),
        "accessibilityEnabled" to LauncherHelper.isAccessibilityServiceEnabled(ctx),
        "overlayGranted" to Settings.canDrawOverlays(ctx),
        "notificationListenerGranted" to LauncherHelper.isNotificationListenerGranted(ctx),
        "batteryOptimizationIgnored" to LauncherHelper.isBatteryOptimizationIgnored(ctx),
        "developerOptionsEnabled" to LauncherHelper.isDeveloperOptionsEnabled(ctx),
        "usbDebuggingEnabled" to LauncherHelper.isUsbDebuggingEnabled(ctx)
      )
    }

    AsyncFunction("getTodayScreenTimeMinutes") { dayResetHour: Int ->
      UsageStatsHelper.getTodayScreenTimeMinutes(ctx, dayResetHour)
    }

    AsyncFunction("getTodayUsageBreakdown") { dayResetHour: Int ->
      val (totalSeconds, items) = UsageStatsHelper.getTodayUsageBreakdown(ctx, dayResetHour)
      mapOf<String, Any?>(
        "totalSeconds" to totalSeconds,
        "apps" to items.map { item ->
          mapOf<String, Any?>(
            "packageName" to item.packageName,
            "label" to item.label,
            "usedSeconds" to item.usedSeconds
          )
        }
      )
    }

    AsyncFunction("getBatteryLevel") {
      LauncherHelper.getBatteryLevel(ctx)
    }

    AsyncFunction("getClockStatus") {
      val s = MonotonicClockGuard.readAndUpdate(ctx)
      mapOf<String, Any?>(
        "wallTimeMs" to s.wallTimeMs,
        "elapsedRealtimeMs" to s.elapsedRealtimeMs,
        "bootCount" to s.bootCount,
        "cumulativeElapsedMs" to s.cumulativeElapsedMs,
        "tamperSuspected" to s.tamperSuspected
      )
    }

    AsyncFunction("syncSnapshotJson") { snapshotJson: String ->
      GuardPreferences.saveSnapshotJson(ctx, snapshotJson)
    }

    AsyncFunction("loadSnapshotJson") {
      GuardPreferences.loadSnapshotJson(ctx)
    }

    AsyncFunction("getDigestNotifications") {
      val arr = JSONArray(GuardPreferences.loadDigestJson(ctx))
      val list = mutableListOf<Map<String, Any?>>()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        list.add(
          mapOf<String, Any?>(
            "id" to obj.optString("id"),
            "packageName" to obj.optString("packageName"),
            "appLabel" to obj.optString("appLabel"),
            "title" to obj.optString("title"),
            "text" to obj.optString("text"),
            "postedAtWallMs" to obj.optLong("postedAtWallMs")
          )
        )
      }
      list
    }

    AsyncFunction("clearDigestNotifications") {
      GuardPreferences.clearDigest(ctx)
      true
    }

    AsyncFunction("wipeAllData") {
      GuardPreferences.wipeAllData(ctx)
      true
    }
  }
}
