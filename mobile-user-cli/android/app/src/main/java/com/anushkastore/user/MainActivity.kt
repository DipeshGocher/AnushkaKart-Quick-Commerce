package com.anushkastore.user

import android.content.Context
import android.content.res.Configuration
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory
import com.zoontek.rnbootsplash.RNBootSplash

class MainActivity : ReactActivity() {

  // true when Android closed the app in the background and is opening it again (not after a swipe from recents)
  private var restored = false

  // same text size and screen scale on every phone (see UiScale)
  override fun attachBaseContext(newBase: Context) {
    super.attachBaseContext(UiScale.wrap(newBase))
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig) // React Native re-reads the screen here
    UiScale.applyToReactNative(this)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    restored = savedInstanceState != null
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    RNBootSplash.init(this, R.style.BootTheme) // show the logo until JS is ready
    super.onCreate(savedInstanceState)
    UiScale.applyToReactNative(this)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "MobileUser"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      object : DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled) {
        override fun getLaunchOptions(): Bundle = Bundle().apply { putBoolean("restored", restored) }
      }
}
