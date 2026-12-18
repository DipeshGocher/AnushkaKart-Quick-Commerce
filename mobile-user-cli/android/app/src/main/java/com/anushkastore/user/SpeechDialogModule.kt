package com.anushkastore.user

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Fallback for voice search: the phone's own "Speak now" screen (RecognizerIntent). It works on phones where the
// in-app SpeechRecognizer service is missing or refuses to start. Resolves with the spoken text ("" when cancelled).
class SpeechDialogModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {
  private var pending: Promise? = null

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName() = "SpeechDialog"

  @ReactMethod
  fun listen(lang: String, prompt: String, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("no_activity", "No screen to show the voice dialog")
      return
    }
    if (pending != null) {
      promise.reject("busy", "Voice dialog is already open")
      return
    }
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
      putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    }
    try {
      pending = promise
      activity.startActivityForResult(intent, REQUEST_CODE)
    } catch (e: Exception) {
      pending = null
      promise.reject("unavailable", e.message ?: "No voice input app on this phone")
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST_CODE) return
    val promise = pending ?: return
    pending = null
    if (resultCode == Activity.RESULT_OK) {
      val list = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
      promise.resolve(list?.firstOrNull() ?: "")
    } else {
      promise.resolve("")
    }
  }

  override fun onNewIntent(intent: Intent) {}

  companion object {
    private const val REQUEST_CODE = 7311
  }
}
