package com.wangruoshi.miaoxun

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ViewManager

@ReactModule(name = MiaoxunOverlayKeysModule.NAME)
class MiaoxunOverlayKeysModule(
  private val context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  companion object {
    const val NAME = "MiaoxunOverlayKeys"
  }

  @Volatile private var escapeOwner: String? = null

  override fun getName() = NAME

  @ReactMethod
  fun setEscapeOwner(owner: String?) {
    escapeOwner = owner
  }

  fun dispatchEscape(): Boolean {
    val owner = escapeOwner ?: return false
    if (!context.hasActiveReactInstance()) return false
    context.emitDeviceEvent("miaoxunOverlayEscape", owner)
    return true
  }
}

class MiaoxunOverlayKeysPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(MiaoxunOverlayKeysModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
