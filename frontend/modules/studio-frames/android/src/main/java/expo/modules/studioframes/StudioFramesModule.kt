package expo.modules.studioframes

import android.graphics.Bitmap
import android.graphics.Color
import android.view.View
import android.view.ViewGroup
import androidx.camera.view.PreviewView
import com.facebook.react.bridge.ReactContext
import com.facebook.react.uimanager.UIManagerHelper
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class StudioFramesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StudioFrames")

    AsyncFunction("sample") { tag: Int ->
      val context = appContext.reactContext as? ReactContext ?: return@AsyncFunction null
      val view = UIManagerHelper.getUIManagerForReactTag(context, tag)?.resolveView(tag)
      val preview = findPreview(view) ?: return@AsyncFunction null
      if (preview.previewStreamState.value != PreviewView.StreamState.STREAMING) return@AsyncFunction null
      val bitmap = preview.bitmap ?: return@AsyncFunction null
      try {
        sampleGrid(bitmap)
      } finally {
        bitmap.recycle()
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") { /* Android holds no state between samples. */ }
  }

  private fun findPreview(view: View?): PreviewView? {
    if (view is PreviewView) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        findPreview(view.getChildAt(index))?.let { return it }
      }
    }
    return null
  }

  private fun sampleGrid(bitmap: Bitmap): List<Int> {
    val scale = minOf(bitmap.width / 48f, bitmap.height / 64f)
    return List(48 * 64) { i ->
      val x = bitmap.width / 2f + (i % 48 - 23.5f) * scale
      val y = bitmap.height / 2f + (i / 48 - 31.5f) * scale
      val pixel = bitmap.getPixel(x.toInt(), y.toInt())
      (77 * Color.red(pixel) + 150 * Color.green(pixel) + 29 * Color.blue(pixel)) shr 8
    }
  }
}
