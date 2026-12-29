package expo.modules.dumbphone

import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.TextView
import java.lang.ref.WeakReference
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Centralized handle so launching any sensitive/banking app (e.g., InstaPay) can
 * synchronously detach any active overlay window before the target SplashActivity starts.
 */
object FloatingTimerOverlayManager {
  @Volatile
  private var activeRef: WeakReference<FloatingTimerOverlay>? = null

  fun register(overlay: FloatingTimerOverlay) {
    activeRef = WeakReference(overlay)
  }

  fun unregister(overlay: FloatingTimerOverlay) {
    if (activeRef?.get() === overlay) {
      activeRef = null
    }
  }

  fun hideImmediately() {
    activeRef?.get()?.hideNow()
  }
}

/**
 * Minimal monochrome floating countdown pill.
 * Phone-Safety Invariant: uses FLAG_NOT_FOCUSABLE | FLAG_NOT_TOUCH_MODAL so it never
 * steals focus or blocks underlying taps (zero tapjacking / zero UI lockout).
 */
class FloatingTimerOverlay(private val context: Context) {
  private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
  private val mainHandler = Handler(Looper.getMainLooper())
  private var pillView: TextView? = null
  private var params: WindowManager.LayoutParams? = null
  @Volatile private var pendingShow: Boolean = false

  fun isShowing(): Boolean {
    if (pendingShow) return true
    val view = pillView ?: return false
    return view.isAttachedToWindow
  }

  fun showOrUpdate(remainingSeconds: Int) {
    if (!Settings.canDrawOverlays(context) || windowManager == null) return

    FloatingTimerOverlayManager.register(this)
    pendingShow = true
    mainHandler.post {
      try {
        val text = formatMMSS(remainingSeconds)
        val borderColor = when {
          remainingSeconds <= 15 -> Color.parseColor("#EF4444")
          remainingSeconds <= 60 -> Color.parseColor("#F59E0B")
          else -> Color.parseColor("#F5F5F5")
        }

        if (pillView != null && pillView?.isAttachedToWindow == false) {
          hideInternal()
        }

        if (pillView == null) {
          val tv = TextView(context).apply {
            setTextColor(borderColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.MONOSPACE
            setPadding(dp(12), dp(5), dp(12), dp(5))
            background = buildPillBg(borderColor)
          }
          val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
          } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
          }
          val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
              WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT
          ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = dp(16)
            y = dp(96)
          }

          attachEdgeDragListener(tv, lp)
          windowManager.addView(tv, lp)
          pillView = tv
          params = lp
        }

        pillView?.apply {
          this.text = "● $text"
          setTextColor(borderColor)
          background = buildPillBg(borderColor)
        }
        pendingShow = false
      } catch (_: Exception) {
        // Defensive guard against BadTokenException during rotation/shutdown
        hideInternal()
      }
    }
  }

  fun hide() {
    pendingShow = false
    mainHandler.post { hideInternal() }
  }

  fun hideNow() {
    pendingShow = false
    if (Looper.myLooper() == Looper.getMainLooper()) {
      hideInternal()
      return
    }
    val latch = CountDownLatch(1)
    mainHandler.post {
      try {
        hideInternal()
      } finally {
        latch.countDown()
      }
    }
    try {
      latch.await(150L, TimeUnit.MILLISECONDS)
    } catch (_: Exception) {
    }
  }

  private fun hideInternal() {
    pendingShow = false
    FloatingTimerOverlayManager.unregister(this)
    val view = pillView ?: return
    try {
      windowManager?.removeViewImmediate(view)
    } catch (_: Exception) {
      // View may already be detached
    } finally {
      pillView = null
      params = null
    }
  }

  private fun attachEdgeDragListener(tv: TextView, lp: WindowManager.LayoutParams) {
    var startY = 0
    var touchY = 0f
    tv.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startY = lp.y
          touchY = event.rawY
          true
        }
        MotionEvent.ACTION_MOVE -> {
          lp.y = (startY + (event.rawY - touchY).toInt()).coerceAtLeast(dp(36))
          try {
            windowManager?.updateViewLayout(tv, lp)
          } catch (_: Exception) {
          }
          true
        }
        else -> false
      }
    }
  }

  private fun buildPillBg(strokeColor: Int): GradientDrawable {
    return GradientDrawable().apply {
      shape = GradientDrawable.RECTANGLE
      cornerRadius = dp(999).toFloat()
      setColor(Color.parseColor("#E60A0A0A"))
      setStroke(dp(1), strokeColor)
    }
  }

  private fun dp(value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      context.resources.displayMetrics
    ).toInt()
  }

  private fun formatMMSS(totalSeconds: Int): String {
    val safe = totalSeconds.coerceAtLeast(0)
    return "%02d:%02d".format(safe / 60, safe % 60)
  }
}
