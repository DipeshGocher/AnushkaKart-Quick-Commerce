package com.anushkastore.user

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import com.facebook.react.uimanager.DisplayMetricsHolder
import kotlin.math.min

/**
 * Keeps the app looking the same on every phone.
 *
 * - Font size: the phone's "Font size" setting may make text smaller, never bigger than designed.
 *   (Bigger text broke words like "Categories" and made every box grow.)
 * - Screen width: the screens are designed for a width of about 392 dp. A narrower phone, or one with
 *   a large "Display size" setting, gets the whole UI scaled down to fit. Wider phones and tablets are
 *   not touched.
 */
object UiScale {
  private const val DESIGN_WIDTH_DP = 392
  private const val MAX_FONT_SCALE = 1.0f

  /** The context every screen should use. Returns [base] itself when nothing has to change. */
  fun wrap(base: Context): Context {
    val current = base.resources.configuration
    val screen = Resources.getSystem().displayMetrics
    val widthPx = min(screen.widthPixels, screen.heightPixels)

    val densityDpi = min(current.densityDpi, widthPx * 160 / DESIGN_WIDTH_DP)
    val fontScale = min(current.fontScale, MAX_FONT_SCALE)
    if (densityDpi == current.densityDpi && fontScale == current.fontScale) return base

    val override = Configuration()
    override.fontScale = fontScale
    override.densityDpi = densityDpi
    return base.createConfigurationContext(override)
  }

  /**
   * React Native reads the screen density straight from the display, which ignores [wrap].
   * Give it the same numbers, or layout and text would be measured with two different scales.
   */
  fun applyToReactNative(context: Context) {
    DisplayMetricsHolder.initDisplayMetricsIfNotInitialized(context)
    val target = DisplayMetricsHolder.getScreenDisplayMetrics()
    val own = context.resources.displayMetrics
    target.density = own.density
    target.densityDpi = own.densityDpi
    @Suppress("DEPRECATION")
    target.scaledDensity = own.scaledDensity
  }
}
