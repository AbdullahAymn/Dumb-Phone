package expo.modules.dumbphone

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import expo.modules.kotlin.Promise
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native Fingerprint / Face / Device PIN App Lock helper.
 * Uses Android framework BiometricPrompt (API 29+) with KeyguardManager fallback (API 24-28)
 * so zero extra heavyweight dependencies or custom credential storage are needed (OWASP M6/M10).
 */
object BiometricAuthHelper {
  const val REQUEST_CODE_CONFIRM_CREDENTIAL = 4102

  @Volatile
  private var pendingFallbackPromise: Promise? = null

  @Volatile
  private var pendingFallbackPackage: String? = null

  fun isDeviceSecure(context: Context): Boolean {
    return try {
      val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?: return false
      km.isDeviceSecure
    } catch (_: Exception) {
      false
    }
  }

  fun authenticate(
    activity: Activity?,
    context: Context,
    packageName: String,
    title: String,
    subtitle: String,
    promise: Promise
  ) {
    if (!isDeviceSecure(context)) {
      promise.resolve(
        mapOf<String, Any?>(
          "authenticated" to false,
          "error" to "NO_DEVICE_CREDENTIAL"
        )
      )
      return
    }
    if (activity == null || activity.isFinishing) {
      promise.resolve(
        mapOf<String, Any?>(
          "authenticated" to false,
          "error" to "NO_ACTIVITY"
        )
      )
      return
    }

    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        try {
          val settled = AtomicBoolean(false)
          val builder = BiometricPrompt.Builder(activity)
            .setTitle(title.ifBlank { "Unlock App" })
            .setSubtitle(subtitle.ifBlank { "Verify with fingerprint, face, or device PIN" })

          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setAllowedAuthenticators(
              BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.BIOMETRIC_WEAK or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
          } else {
            @Suppress("DEPRECATION")
            builder.setDeviceCredentialAllowed(true)
          }

          val prompt = builder.build()
          val signal = CancellationSignal()
          prompt.authenticate(
            signal,
            activity.mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
              override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                if (settled.compareAndSet(false, true)) {
                  GuardPreferences.markBiometricUnlocked(context, packageName)
                  promise.resolve(
                    mapOf<String, Any?>(
                      "authenticated" to true,
                      "error" to null
                    )
                  )
                }
              }

              override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                if (settled.compareAndSet(false, true)) {
                  promise.resolve(
                    mapOf<String, Any?>(
                      "authenticated" to false,
                      "error" to (errString?.toString() ?: "AUTH_ERROR")
                    )
                  )
                }
              }

              override fun onAuthenticationFailed() {
                // Intentionally do not settle — allow user to retry biometric verification.
              }
            }
          )
          return@runOnUiThread
        } catch (_: Exception) {
          // Fall through cleanly to KeyguardManager device credential confirmation.
        }
      }

      launchKeyguardFallback(activity, context, packageName, title, subtitle, promise)
    }
  }

  private fun launchKeyguardFallback(
    activity: Activity,
    context: Context,
    packageName: String,
    title: String,
    subtitle: String,
    promise: Promise
  ) {
    try {
      val km = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      @Suppress("DEPRECATION")
      val intent = km?.createConfirmDeviceCredentialIntent(
        title.ifBlank { "Unlock App" },
        subtitle.ifBlank { "Confirm your device lock to continue" }
      )
      if (intent == null) {
        promise.resolve(
          mapOf<String, Any?>(
            "authenticated" to false,
            "error" to "NO_DEVICE_CREDENTIAL"
          )
        )
        return
      }
      pendingFallbackPromise?.resolve(
        mapOf<String, Any?>(
          "authenticated" to false,
          "error" to "SUPERSEDED"
        )
      )
      pendingFallbackPromise = promise
      pendingFallbackPackage = packageName
      activity.startActivityForResult(intent, REQUEST_CODE_CONFIRM_CREDENTIAL)
    } catch (e: Exception) {
      pendingFallbackPromise = null
      pendingFallbackPackage = null
      promise.resolve(
        mapOf<String, Any?>(
          "authenticated" to false,
          "error" to (e.message ?: "AUTH_UNAVAILABLE")
        )
      )
    }
  }

  fun onActivityResult(context: Context, requestCode: Int, resultCode: Int) {
    if (requestCode != REQUEST_CODE_CONFIRM_CREDENTIAL) return
    val promise = pendingFallbackPromise ?: return
    val pkg = pendingFallbackPackage
    pendingFallbackPromise = null
    pendingFallbackPackage = null

    if (resultCode == Activity.RESULT_OK && !pkg.isNullOrBlank()) {
      GuardPreferences.markBiometricUnlocked(context, pkg)
      promise.resolve(
        mapOf<String, Any?>(
          "authenticated" to true,
          "error" to null
        )
      )
    } else {
      promise.resolve(
        mapOf<String, Any?>(
          "authenticated" to false,
          "error" to "CANCELLED"
        )
      )
    }
  }
}
