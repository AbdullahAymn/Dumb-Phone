package expo.modules.dumbphone

import android.app.Activity
import android.app.AppOpsManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.LauncherApps
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.os.UserManager
import android.provider.Settings
import android.text.TextUtils

data class AppEntry(
  val packageName: String,
  val label: String,
  val componentName: String,
  val profileTag: String,
  val isSystem: Boolean
)

/**
 * Lightweight text-only launcher helper.
 * Transfers ZERO icon bitmaps across the JS bridge to guarantee instant Home/Drawer paint.
 */
object LauncherHelper {
  const val REQUEST_CODE_ROLE_HOME = 4101

  fun getInstalledApps(context: Context): List<AppEntry> {
    val launcherApps = context.getSystemService(Context.LAUNCHER_APPS_SERVICE) as? LauncherApps
      ?: return emptyList()
    val userManager = context.getSystemService(Context.USER_SERVICE) as? UserManager
      ?: return emptyList()
    val myHandle = Process.myUserHandle()
    val results = mutableListOf<AppEntry>()

    for (handle in userManager.userProfiles) {
      val profileTag = if (handle == myHandle) "personal" else "work"
      try {
        val activities = launcherApps.getActivityList(null, handle)
        for (info in activities) {
          val pkg = info.applicationInfo.packageName ?: continue
          if (pkg == context.packageName) continue
          val isSys = (info.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0
          results.add(
            AppEntry(
              packageName = pkg,
              label = info.label?.toString() ?: pkg,
              componentName = info.componentName.flattenToShortString(),
              profileTag = profileTag,
              isSystem = isSys
            )
          )
        }
      } catch (_: Exception) {
        // Skip restricted profiles safely without crashing launcher
      }
    }
    return results.sortedBy { it.label.lowercase() }
  }

  fun launchApp(context: Context, packageName: String): Boolean {
    return try {
      val pm = context.packageManager
      val intent = pm.getLaunchIntentForPackage(packageName) ?: return false
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun openDialer(context: Context): Boolean {
    return safeStartActivity(context, Intent(Intent.ACTION_DIAL))
  }

  fun openSystemSettings(context: Context): Boolean {
    return safeStartActivity(context, Intent(Settings.ACTION_SETTINGS))
  }

  fun requestDefaultHomeRole(activity: Activity?, context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = context.getSystemService(Context.ROLE_SERVICE) as? RoleManager
      if (roleManager != null) {
        if (roleManager.isRoleHeld(RoleManager.ROLE_HOME)) {
          return true
        }
        if (activity != null && roleManager.isRoleAvailable(RoleManager.ROLE_HOME)) {
          return try {
            // IMPORTANT: Do NOT add FLAG_ACTIVITY_NEW_TASK — RequestRoleActivity requires
            // a valid calling Activity via startActivityForResult or it silently cancels.
            val intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_HOME)
            activity.startActivityForResult(intent, REQUEST_CODE_ROLE_HOME)
            true
          } catch (_: Exception) {
            openHomeSettingsPage(context)
          }
        }
      }
    }
    return openHomeSettingsPage(context)
  }

  fun openHomeSettingsPage(context: Context): Boolean {
    return safeStartActivity(context, Intent(Settings.ACTION_HOME_SETTINGS)) ||
      safeStartActivity(context, Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS)) ||
      openAppDetailsSettings(context)
  }

  fun openAppDetailsSettings(context: Context): Boolean {
    val intent = Intent(
      Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
      Uri.parse("package:${context.packageName}")
    )
    return safeStartActivity(context, intent)
  }

  fun openDefaultHomeSettings(context: Context): Boolean {
    return openHomeSettingsPage(context)
  }

  fun openAccessibilitySettings(context: Context): Boolean {
    return safeStartActivity(context, Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
  }

  fun openUsageAccessSettings(context: Context): Boolean {
    return safeStartActivity(context, Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
  }

  fun openOverlaySettings(context: Context): Boolean {
    val intent = Intent(
      Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
      Uri.parse("package:${context.packageName}")
    )
    return safeStartActivity(context, intent)
  }

  fun openNotificationListenerSettings(context: Context): Boolean {
    return safeStartActivity(context, Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
  }

  fun requestIgnoreBatteryOptimizations(context: Context): Boolean {
    val intent = Intent(
      Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
      Uri.parse("package:${context.packageName}")
    )
    return safeStartActivity(context, intent) ||
      safeStartActivity(context, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
  }

  private fun safeStartActivity(context: Context, intent: Intent): Boolean {
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      false
    }
  }

  fun isDefaultHome(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = context.getSystemService(Context.ROLE_SERVICE) as? RoleManager
      roleManager?.isRoleHeld(RoleManager.ROLE_HOME) == true
    } else {
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      val resolve = context.packageManager.resolveActivity(intent, 0)
      resolve?.activityInfo?.packageName == context.packageName
    }
  }

  fun isUsageStatsGranted(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  fun isAccessibilityServiceEnabled(context: Context): Boolean {
    val expected = ComponentName(context, GuardAccessibilityService::class.java).flattenToString()
    val enabled = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ) ?: return false
    val splitter = TextUtils.SimpleStringSplitter(':')
    splitter.setString(enabled)
    while (splitter.hasNext()) {
      if (splitter.next().equals(expected, ignoreCase = true)) return true
    }
    return false
  }

  fun isNotificationListenerGranted(context: Context): Boolean {
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      ?: return false
    return flat.contains(context.packageName)
  }

  fun isBatteryOptimizationIgnored(context: Context): Boolean {
    val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return pm.isIgnoringBatteryOptimizations(context.packageName)
  }

  fun getBatteryLevel(context: Context): Int {
    return try {
      val status = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = status?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = status?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
      if (level >= 0 && scale > 0) (level * 100 / scale) else 100
    } catch (_: Exception) {
      100
    }
  }
}
