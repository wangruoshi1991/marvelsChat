package com.wangruoshi.miaoxun

import android.Manifest.permission.ACCESS_MEDIA_LOCATION
import android.Manifest.permission.READ_EXTERNAL_STORAGE
import android.Manifest.permission.READ_MEDIA_IMAGES
import android.Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
import android.content.ContentUris
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

class MiaoxunChatPhotoLibrary(
  private val context: ReactApplicationContext,
) : ReactContextBaseJavaModule(context) {
  private companion object {
    const val MAX_IMAGE_BYTES = 8 * 1024 * 1024
    const val MAX_EDIT_EDGE = 2560
    const val CROP_EPSILON = 0.000001
    const val MAX_ORIGINAL_PIXELS = 25_000_000L
  }

  private class OriginalPhotoError(val code: String, message: String) : IOException(message)

  private val tasks = Executors.newFixedThreadPool(2)
  private val resolver = context.contentResolver
  private val directory = File(context.cacheDir, "MiaoxunChatPhotoLibrary")
  private val photos = MediaStore.Images.Media.EXTERNAL_CONTENT_URI
  private val photoOrder = "${MediaStore.Images.Media.DATE_ADDED} DESC, ${MediaStore.Images.Media._ID} DESC"

  init {
    directory.listFiles()?.forEach { it.delete() }
  }

  override fun getName() = "MiaoxunChatPhotoLibrary"

  private fun accessName(): String {
    val all = if (Build.VERSION.SDK_INT >= 33) READ_MEDIA_IMAGES else READ_EXTERNAL_STORAGE
    if (context.checkSelfPermission(all) == PERMISSION_GRANTED) return "granted"
    if (Build.VERSION.SDK_INT >= 34 &&
      context.checkSelfPermission(READ_MEDIA_VISUAL_USER_SELECTED) == PERMISSION_GRANTED
    ) return "limited"
    return "denied"
  }

  @ReactMethod
  fun access(request: Boolean, promise: Promise) {
    // RN uses PermissionsAndroid for Android permission prompts.
    promise.resolve(accessName())
  }

  @ReactMethod
  fun getAlbums(promise: Promise) {
    tasks.execute {
      try {
        val access = accessName()
        val albums = Arguments.createArray()
        if (access != "denied") {
          val fields = arrayOf(MediaStore.Images.Media.BUCKET_ID, MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
          val seen = mutableSetOf<String>()
          // Query visible image rows so Android's selected-photos permission also scopes the buckets.
          resolver.query(photos, fields, null, null, photoOrder)?.use { cursor ->
            while (cursor.moveToNext()) {
              val id = cursor.getString(0)
              val title = cursor.getString(1)
              if (id.isNullOrBlank() || title.isNullOrBlank() || !seen.add(id)) continue
              albums.pushMap(Arguments.createMap().apply {
                putString("id", id)
                putString("title", title)
              })
            }
          } ?: throw IOException("Photo album query unavailable")
          check(accessName() == access)
        }
        promise.resolve(Arguments.createMap().apply {
          putString("access", access)
          putArray("albums", albums)
        })
      } catch (error: Exception) {
        promise.reject("chat_photo_albums", "Could not load your photo albums.", error)
      }
    }
  }

  @ReactMethod
  fun list(offset: Int, limit: Int, albumId: String?, promise: Promise) {
    if (offset < 0 || limit !in 1..96 || (albumId != null && (albumId.isBlank() || albumId.length > 512))) {
      promise.reject("chat_photo_page", "Invalid photo page.")
      return
    }
    tasks.execute {
      try {
        val access = accessName()
        check(access != "denied")
        val items = Arguments.createArray()
        val fields = arrayOf(MediaStore.Images.Media._ID)
        val selection = albumId?.let { "${MediaStore.Images.Media.BUCKET_ID} = ?" }
        val args = albumId?.let { arrayOf(it) }
        val hasMore = resolver.query(photos, fields, selection, args, photoOrder)?.use { cursor ->
          var index = 0
          var available = cursor.moveToPosition(offset)
          while (available && index < limit) {
            val item = Arguments.createMap()
            item.putString("id", cursor.getLong(0).toString())
            items.pushMap(item)
            index++
            available = cursor.moveToNext()
          }
          available
        } ?: throw IOException("Photo query unavailable")
        check(accessName() == access)
        promise.resolve(Arguments.createMap().apply {
          putArray("items", items)
          putBoolean("hasMore", hasMore)
        })
      } catch (error: Exception) {
        promise.reject("chat_photo_page", "Could not load your photo library.", error)
      }
    }
  }

  @ReactMethod
  fun image(id: String, size: Int, exportImage: Boolean, promise: Promise) {
    val photoId = id.toLongOrNull()
    if (photoId == null || photoId <= 0 || size !in 96..2560) {
      promise.reject("chat_photo_invalid", "Invalid photo request.")
      return
    }
    tasks.execute {
      var file: File? = null
      try {
        val access = accessName()
        if (access == "denied") throw SecurityException("Photo access was denied")
        val uri = ContentUris.withAppendedId(photos, photoId)
        val bitmap = decode(uri, size)
        val width = bitmap.width
        val height = bitmap.height
        val data = try {
          encodeJpeg(bitmap, if (exportImage) 90 else 78)
        } finally {
          bitmap.recycle()
        }
        if (data.isEmpty() || data.size > MAX_IMAGE_BYTES) throw IOException("Image exceeds size limit")
        requireVisiblePhoto(uri, access)
        if (!exportImage) {
          promise.resolve("data:image/jpeg;base64," + Base64.encodeToString(data, Base64.NO_WRAP))
          return@execute
        }
        val output = createExportFile()
        file = output
        output.writeBytes(data)
        promise.resolve(processedPhoto(output, data.size, width, height))
      } catch (error: SecurityException) {
        file?.delete()
        promise.reject("chat_photo_permissions", "Could not access this photo.", error)
      } catch (error: Exception) {
        file?.delete()
        promise.reject("chat_photo_unavailable", "Could not read this photo.", error)
      }
    }
  }

  @ReactMethod
  fun editedImage(
    id: String,
    turns: Double,
    x: Double,
    y: Double,
    width: Double,
    height: Double,
    promise: Promise,
  ) {
    val photoId = id.toLongOrNull()
    if (photoId == null || photoId <= 0 || turns !in 0.0..3.0 || turns % 1 != 0.0 ||
      x !in 0.0..<1.0 || y !in 0.0..<1.0 || width !in 0.0..1.0 || height !in 0.0..1.0 ||
      width <= 0 || height <= 0 || x + width > 1.0 + CROP_EPSILON || y + height > 1.0 + CROP_EPSILON
    ) {
      promise.reject("chat_photo_edit_invalid", "Invalid photo edit.")
      return
    }
    tasks.execute {
      var bitmap: Bitmap? = null
      var file: File? = null
      try {
        val access = accessName()
        if (access == "denied") throw SecurityException("Photo access was denied")
        val uri = ContentUris.withAppendedId(photos, photoId)
        bitmap = decode(uri, MAX_EDIT_EDGE)
        if (turns != 0.0) {
          val upright = bitmap
          val rotation = Matrix().apply { setRotate(turns.toFloat() * 90f) }
          bitmap = Bitmap.createBitmap(upright, 0, 0, upright.width, upright.height, rotation, false)
          if (bitmap !== upright) upright.recycle()
        }
        // The crop is relative to the upright image after the user's rotation.
        val rotated = bitmap
        val left = floor(x * rotated.width).toInt().coerceIn(0, rotated.width - 1)
        val top = floor(y * rotated.height).toInt().coerceIn(0, rotated.height - 1)
        val right = ceil((x + width).coerceAtMost(1.0) * rotated.width).toInt().coerceIn(left + 1, rotated.width)
        val bottom = ceil((y + height).coerceAtMost(1.0) * rotated.height).toInt().coerceIn(top + 1, rotated.height)
        bitmap = Bitmap.createBitmap(rotated, left, top, right - left, bottom - top)
        if (bitmap !== rotated) rotated.recycle()
        val data = encodeJpeg(bitmap, 90)
        if (data.isEmpty()) throw IOException("Could not encode edited photo")
        if (data.size > MAX_IMAGE_BYTES) {
          promise.reject("chat_photo_edit_too_large", "Edited photo exceeds 8 MB.")
          return@execute
        }
        requireVisiblePhoto(uri, access)
        val output = createExportFile()
        file = output
        output.writeBytes(data)
        promise.resolve(processedPhoto(output, data.size, bitmap.width, bitmap.height))
      } catch (error: SecurityException) {
        file?.delete()
        promise.reject("chat_photo_edit_permission", "Could not access this photo.", error)
      } catch (error: Exception) {
        file?.delete()
        promise.reject("chat_photo_edit_render", "Could not render this photo edit.", error)
      } finally {
        bitmap?.recycle()
      }
    }
  }

  private fun requireVisiblePhoto(uri: Uri, access: String) {
    val fields = arrayOf(MediaStore.Images.Media._ID)
    val isVisible = resolver.query(uri, fields, null, null, null)?.use { it.moveToFirst() } == true
    if (accessName() != access || !isVisible) throw SecurityException("Photo access changed while reading this photo")
  }

  private fun encodeJpeg(bitmap: Bitmap, quality: Int): ByteArray =
    ByteArrayOutputStream().use { output ->
      if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)) {
        throw IOException("Could not encode photo")
      }
      output.toByteArray()
    }

  private fun createExportFile(): File {
    if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory) {
      throw IOException("Photo export directory unavailable")
    }
    return File(directory, "${UUID.randomUUID()}.jpg")
  }

  private fun processedPhoto(file: File, byteSize: Int, width: Int, height: Int): WritableMap =
    Arguments.createMap().apply {
      putString("uri", Uri.fromFile(file).toString())
      putString("kind", "image")
      putString("originalFilename", file.name)
      putString("mimeType", "image/jpeg")
      putString("chatAlbumKey", file.nameWithoutExtension)
      putInt("byteSize", byteSize)
      putInt("width", width)
      putInt("height", height)
    }

  @ReactMethod
  fun originalImage(id: String, promise: Promise) {
    val photoId = id.toLongOrNull()
    if (photoId == null || photoId <= 0) {
      promise.reject("chat_photo_invalid", "Invalid photo request.")
      return
    }
    tasks.execute {
      var file: File? = null
      try {
        check(accessName() != "denied")
        val uri = ContentUris.withAppendedId(photos, photoId)
        val displayName = originalPhotoName(uri)
        requireOriginalPhotoPermission()
        // Android 10+ can redact location metadata unless the URI explicitly requires original bytes.
        val originalUri = if (Build.VERSION.SDK_INT >= 29) MediaStore.setRequireOriginal(uri) else uri
        if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory) {
          throw IOException("Photo export directory unavailable")
        }
        val key = UUID.randomUUID().toString()
        val output = File(directory, "$key.jpg")
        file = output
        val byteSize = try {
          copyOriginalPhoto(originalUri, output)
        } catch (error: SecurityException) {
          if (Build.VERSION.SDK_INT < 29 || accessName() == "denied") throw error
          throw OriginalPhotoError("chat_photo_original_permission", "Android could not grant access to the original photo.")
        }
        val (width, height) = readOriginalPhotoDimensions(output)
        check(accessName() != "denied")
        requireOriginalPhotoPermission()
        originalPhotoName(uri)
        val originalFilename = displayName?.takeIf { name ->
          name.isNotBlank() && name.length <= 180 && name.none { it < ' ' || it == '/' || it == '\\' }
        } ?: output.name
        promise.resolve(Arguments.createMap().apply {
          putString("uri", Uri.fromFile(output).toString())
          putString("kind", "image")
          putString("originalFilename", originalFilename)
          putString("mimeType", "image/jpeg")
          putString("chatAlbumKey", key)
          putInt("byteSize", byteSize)
          putInt("width", width)
          putInt("height", height)
        })
      } catch (error: Exception) {
        file?.delete()
        if (error is OriginalPhotoError) {
          promise.reject(error.code, error.message, error)
        } else {
          promise.reject("chat_photo_unavailable", "Could not read this photo.", error)
        }
      }
    }
  }

  private fun originalPhotoName(uri: Uri): String? {
    val fields = arrayOf(MediaStore.Images.Media.MIME_TYPE, MediaStore.Images.Media.DISPLAY_NAME)
    val cursor = resolver.query(uri, fields, null, null, null)
      ?: throw IOException("Original photo metadata unavailable")
    return cursor.use {
      if (!it.moveToFirst()) throw IOException("Photo is no longer readable")
      if (it.getString(0) != "image/jpeg") {
        throw OriginalPhotoError("chat_photo_original_unsupported", "Only original JPEG photos are supported.")
      }
      it.getString(1)
    }
  }

  private fun requireOriginalPhotoPermission() {
    if (Build.VERSION.SDK_INT >= 29 && context.checkSelfPermission(ACCESS_MEDIA_LOCATION) != PERMISSION_GRANTED) {
      throw OriginalPhotoError("chat_photo_original_permission", "Android requires photo location access to read the original photo.")
    }
  }

  private fun copyOriginalPhoto(uri: Uri, file: File): Int {
    val source = resolver.openInputStream(uri) ?: throw IOException("Could not open original photo")
    return source.use { input ->
      file.outputStream().use { output ->
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        var byteSize = 0
        while (true) {
          val count = input.read(buffer, 0, minOf(buffer.size, MAX_IMAGE_BYTES - byteSize + 1))
          if (count < 0) break
          byteSize += count
          if (byteSize > MAX_IMAGE_BYTES) {
            throw OriginalPhotoError("chat_photo_original_too_large", "Original photo exceeds 8 MB.")
          }
          output.write(buffer, 0, count)
        }
        byteSize
      }
    }
  }

  private fun readOriginalPhotoDimensions(file: File): Pair<Int, Int> {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(file.path, bounds)
    if (bounds.outMimeType != "image/jpeg") {
      throw OriginalPhotoError("chat_photo_original_unsupported", "Only original JPEG photos are supported.")
    }
    val width = bounds.outWidth
    val height = bounds.outHeight
    if (width <= 0 || height <= 0) throw IOException("Invalid JPEG dimensions")
    if (width.toLong() * height > MAX_ORIGINAL_PIXELS) {
      throw OriginalPhotoError("chat_photo_original_dimensions", "Original photo exceeds 25 megapixels.")
    }
    val orientation = ExifInterface(file.path).getAttributeInt(
      ExifInterface.TAG_ORIENTATION,
      ExifInterface.ORIENTATION_NORMAL,
    )
    return when (orientation) {
      ExifInterface.ORIENTATION_TRANSPOSE, ExifInterface.ORIENTATION_ROTATE_90,
      ExifInterface.ORIENTATION_TRANSVERSE, ExifInterface.ORIENTATION_ROTATE_270 -> height to width
      else -> width to height
    }
  }

  private fun decode(uri: Uri, size: Int): Bitmap {
    if (Build.VERSION.SDK_INT >= 28) {
      return ImageDecoder.decodeBitmap(ImageDecoder.createSource(resolver, uri)) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val (width, height) = info.size.let { it.width to it.height }
        val scale = minOf(1.0, size.toDouble() / max(width, height))
        decoder.setTargetSize(max(1, (width * scale).roundToInt()), max(1, (height * scale).roundToInt()))
      }
    }

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Invalid image")
    var sample = 1
    val longest = max(bounds.outWidth, bounds.outHeight)
    while (longest / sample / 2 >= size) sample *= 2
    val bitmap = resolver.openInputStream(uri)?.use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: throw IOException("Invalid image")
    var result: Bitmap? = null
    try {
      val orientation = resolver.openInputStream(uri)?.use {
        try { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
        catch (_: IOException) { ExifInterface.ORIENTATION_NORMAL }
      } ?: ExifInterface.ORIENTATION_NORMAL
      val scale = minOf(1f, size.toFloat() / max(bitmap.width, bitmap.height))
      val matrix = Matrix().apply {
        when (orientation) {
          ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> setScale(-1f, 1f)
          ExifInterface.ORIENTATION_ROTATE_180 -> setRotate(180f)
          ExifInterface.ORIENTATION_FLIP_VERTICAL -> setScale(1f, -1f)
          ExifInterface.ORIENTATION_TRANSPOSE -> { setRotate(90f); postScale(-1f, 1f) }
          ExifInterface.ORIENTATION_ROTATE_90 -> setRotate(90f)
          ExifInterface.ORIENTATION_TRANSVERSE -> { setRotate(-90f); postScale(-1f, 1f) }
          ExifInterface.ORIENTATION_ROTATE_270 -> setRotate(-90f)
        }
        postScale(scale, scale)
      }
      result = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
      return result
    } finally {
      if (result !== bitmap) bitmap.recycle()
    }
  }

  @ReactMethod
  fun release(key: String, promise: Promise) {
    if (!key.matches(Regex("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))) {
      promise.reject("chat_photo_invalid", "Invalid temporary photo.")
      return
    }
    tasks.execute {
      val file = File(directory, "$key.jpg")
      try {
        if (file.exists() && !file.delete()) throw IOException("Photo cleanup failed")
        promise.resolve(null)
      } catch (error: Exception) {
        promise.reject("chat_photo_cleanup", "Could not remove the temporary photo.", error)
      }
    }
  }

  override fun invalidate() {
    tasks.shutdown()
    super.invalidate()
  }
}
