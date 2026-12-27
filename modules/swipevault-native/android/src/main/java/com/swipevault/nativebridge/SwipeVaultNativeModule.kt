package com.swipevault.nativebridge

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileInputStream
import java.io.InputStream
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

class SwipeVaultNativeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SwipeVaultNative")

    AsyncFunction("getStorageStats") {
      val stat = StatFs(Environment.getDataDirectory().path)
      val totalBytes = stat.totalBytes.toDouble()
      val freeBytes = stat.availableBytes.toDouble()
      val usedBytes = (totalBytes - freeBytes).coerceAtLeast(0.0)
      val usedPercent = if (totalBytes > 0.0) ((usedBytes / totalBytes) * 100.0) else 0.0
      mapOf(
        "totalBytes" to totalBytes,
        "freeBytes" to freeBytes,
        "usedBytes" to usedBytes,
        "usedPercent" to usedPercent
      )
    }

    Function("hasAllFilesAccess") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Environment.isExternalStorageManager()
      } else {
        true
      }
    }

    AsyncFunction("requestAllFilesAccess") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        try {
          val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          context.startActivity(intent)
          true
        } catch (_: Exception) {
          try {
            val fallback = Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
            true
          } catch (_: Exception) {
            false
          }
        }
      } else {
        true
      }
    }

    AsyncFunction("openAndroidStorageSettings") {
      try {
        val intent = Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
      } catch (_: Exception) {
        try {
          val fallback = Intent(Settings.ACTION_MEMORY_CARD_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          context.startActivity(fallback)
          true
        } catch (_: Exception) {
          false
        }
      }
    }

    Function("getRootStoragePath") {
      Environment.getExternalStorageDirectory().absolutePath
    }

    AsyncFunction("listDirectory") { dirPath: String ->
      val target = File(dirPath)
      if (!target.exists() || !target.isDirectory) {
        return@AsyncFunction emptyList<Map<String, Any>>()
      }
      val children = target.listFiles() ?: return@AsyncFunction emptyList<Map<String, Any>>()
      children
        .filter { !it.name.startsWith(".") }
        .sortedWith(compareByDescending<File> { it.isDirectory }.thenByDescending { it.lastModified() })
        .map { fileToMap(it) }
    }

    AsyncFunction("scanJunkAndLargeFiles") { minLargeBytes: Double ->
      val root = Environment.getExternalStorageDirectory()
      val largeFiles = mutableListOf<Map<String, Any>>()
      val tempJunkFiles = mutableListOf<Map<String, Any>>()
      val emptyFolders = mutableListOf<Map<String, Any>>()
      val apkFiles = mutableListOf<Map<String, Any>>()

      val catBytes = mutableMapOf(
        "images" to 0.0,
        "videos" to 0.0,
        "audio" to 0.0,
        "documents" to 0.0,
        "apks" to 0.0,
        "archives" to 0.0,
        "other" to 0.0
      )
      val catCounts = mutableMapOf(
        "images" to 0,
        "videos" to 0,
        "audio" to 0,
        "documents" to 0,
        "apks" to 0,
        "archives" to 0,
        "other" to 0
      )

      var scannedFileCount = 0
      val junkExts = setOf("tmp", "temp", "log", "bak", "old", "cache", "chk", "dmp")
      val junkNames = setOf("thumbs.db", ".ds_store", "desktop.ini")
      val restrictedSegments = setOf("/Android/data", "/Android/obb")

      fun walk(dir: File, depth: Int) {
        if (depth > 8) return
        val absPath = dir.absolutePath
        if (restrictedSegments.any { absPath.endsWith(it) }) return
        val files = dir.listFiles() ?: return
        if (files.isEmpty() && depth > 0 && !dir.name.startsWith(".") && dir.name != "Android") {
          if (emptyFolders.size < 100) {
            emptyFolders.add(fileToMap(dir))
          }
          return
        }
        for (file in files) {
          if (file.isDirectory) {
            if (!file.name.startsWith(".")) {
              walk(file, depth + 1)
            }
          } else if (file.isFile) {
            scannedFileCount++
            val size = file.length().toDouble()
            val ext = file.extension.lowercase(Locale.US)
            val nameLower = file.name.lowercase(Locale.US)
            val catKey = classifyBucket(ext)

            catBytes[catKey] = (catBytes[catKey] ?: 0.0) + size
            catCounts[catKey] = (catCounts[catKey] ?: 0) + 1

            if (ext in junkExts || nameLower in junkNames) {
              if (tempJunkFiles.size < 200) {
                tempJunkFiles.add(fileToMap(file))
              }
            } else if (ext == "apk") {
              if (apkFiles.size < 100) {
                apkFiles.add(fileToMap(file))
              }
            }

            if (size >= minLargeBytes && largeFiles.size < 150) {
              largeFiles.add(fileToMap(file))
            }
          }
        }
      }

      if (root.exists() && root.canRead()) {
        walk(root, 0)
      }

      val appCacheBytes = computeDirSize(context.cacheDir) +
        (context.externalCacheDir?.let { computeDirSize(it) } ?: 0.0)

      val tempBytes = tempJunkFiles.sumOf { (it["size"] as? Double) ?: 0.0 }
      val apkBytes = apkFiles.sumOf { (it["size"] as? Double) ?: 0.0 }
      val totalReclaimable = appCacheBytes + tempBytes + apkBytes

      largeFiles.sortByDescending { (it["size"] as? Double) ?: 0.0 }

      mapOf(
        "largeFiles" to largeFiles,
        "tempJunkFiles" to tempJunkFiles,
        "emptyFolders" to emptyFolders,
        "apkFiles" to apkFiles,
        "appCacheBytes" to appCacheBytes,
        "totalReclaimableBytes" to totalReclaimable,
        "scannedFileCount" to scannedFileCount,
        "categories" to mapOf(
          "images" to mapOf("bytes" to catBytes["images"]!!, "count" to catCounts["images"]!!),
          "videos" to mapOf("bytes" to catBytes["videos"]!!, "count" to catCounts["videos"]!!),
          "audio" to mapOf("bytes" to catBytes["audio"]!!, "count" to catCounts["audio"]!!),
          "documents" to mapOf("bytes" to catBytes["documents"]!!, "count" to catCounts["documents"]!!),
          "apks" to mapOf("bytes" to catBytes["apks"]!!, "count" to catCounts["apks"]!!),
          "archives" to mapOf("bytes" to catBytes["archives"]!!, "count" to catCounts["archives"]!!),
          "other" to mapOf("bytes" to catBytes["other"]!!, "count" to catCounts["other"]!!)
        )
      )
    }

    AsyncFunction("deleteFiles") { paths: List<String> ->
      var deletedCount = 0
      var freedBytes = 0.0
      val failedPaths = mutableListOf<String>()
      val scannedPaths = mutableListOf<String>()

      for (rawPath in paths) {
        val cleanPath = if (rawPath.startsWith("file://")) Uri.parse(rawPath).path ?: rawPath else rawPath
        val file = File(cleanPath)
        if (!file.exists()) {
          continue
        }
        val sizeBefore = if (file.isDirectory) computeDirSize(file) else file.length().toDouble()
        val deleted = if (file.isDirectory) file.deleteRecursively() else file.delete()
        if (deleted) {
          deletedCount++
          freedBytes += sizeBefore
          scannedPaths.add(cleanPath)
        } else {
          failedPaths.add(cleanPath)
        }
      }

      if (scannedPaths.isNotEmpty()) {
        MediaScannerConnection.scanFile(context, scannedPaths.toTypedArray(), null, null)
      }

      mapOf(
        "deletedCount" to deletedCount,
        "freedBytes" to freedBytes,
        "failedPaths" to failedPaths
      )
    }

    AsyncFunction("createFolder") { parentPath: String, name: String ->
      val trimmed = name.trim()
      if (trimmed.isEmpty() || trimmed.contains("/") || trimmed.contains("\\")) {
        return@AsyncFunction false
      }
      val target = File(parentPath, trimmed)
      if (target.exists()) false else target.mkdirs()
    }

    AsyncFunction("renameFile") { filePath: String, newName: String ->
      val trimmed = newName.trim()
      if (trimmed.isEmpty() || trimmed.contains("/") || trimmed.contains("\\")) {
        return@AsyncFunction null
      }
      val source = File(filePath)
      val parent = source.parentFile ?: return@AsyncFunction null
      val dest = File(parent, trimmed)
      if (!source.exists() || dest.exists()) return@AsyncFunction null
      if (source.renameTo(dest)) {
        MediaScannerConnection.scanFile(
          context,
          arrayOf(source.absolutePath, dest.absolutePath),
          null,
          null
        )
        dest.absolutePath
      } else {
        null
      }
    }

    AsyncFunction("clearAppCache") {
      var freed = 0.0
      freed += clearDirectoryContents(context.cacheDir)
      context.externalCacheDir?.let {
        freed += clearDirectoryContents(it)
      }
      freed
    }

    AsyncFunction("syncWidgetData") { payload: Map<String, Any?> ->
      val prefs = context.getSharedPreferences(SwipeVaultWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE)
      val usedBytes = (payload["usedBytes"] as? Number)?.toLong() ?: 0L
      val totalBytes = (payload["totalBytes"] as? Number)?.toLong() ?: 0L
      val junkBytes = (payload["junkBytes"] as? Number)?.toLong() ?: 0L
      val queuedDeleteCount = (payload["queuedDeleteCount"] as? Number)?.toInt() ?: 0
      val reclaimedBytes = (payload["reclaimedBytes"] as? Number)?.toLong() ?: 0L
      val statusMessage = (payload["statusMessage"] as? String) ?: "Tap to clean junk & media"

      prefs.edit()
        .putLong(SwipeVaultWidgetProvider.KEY_USED_BYTES, usedBytes)
        .putLong(SwipeVaultWidgetProvider.KEY_TOTAL_BYTES, totalBytes)
        .putLong(SwipeVaultWidgetProvider.KEY_JUNK_BYTES, junkBytes)
        .putInt(SwipeVaultWidgetProvider.KEY_QUEUED_COUNT, queuedDeleteCount)
        .putLong(SwipeVaultWidgetProvider.KEY_RECLAIMED_BYTES, reclaimedBytes)
        .putString(SwipeVaultWidgetProvider.KEY_STATUS_MESSAGE, statusMessage)
        .putLong(SwipeVaultWidgetProvider.KEY_UPDATED_AT, System.currentTimeMillis())
        .apply()

      SwipeVaultWidgetProvider.triggerRefresh(context)
      true
    }

    Function("getPinnedWidgetCount") {
      SwipeVaultWidgetProvider.getPinnedWidgetCount(context)
    }

    AsyncFunction("analyzePhotos") { items: List<Map<String, Any?>> ->
      val results = mutableListOf<Map<String, Any>>()
      for (entry in items) {
        val id = (entry["id"] as? String) ?: continue
        val uriStr = (entry["uri"] as? String) ?: continue
        val analyzed = analyzeSinglePhoto(uriStr)
        if (analyzed != null) {
          results.add(
            mapOf(
              "id" to id,
              "dHash" to analyzed.first,
              "blurScore" to analyzed.second,
              "ok" to true
            )
          )
        } else {
          results.add(
            mapOf(
              "id" to id,
              "dHash" to "",
              "blurScore" to -1.0,
              "ok" to false
            )
          )
        }
      }
      results
    }

    AsyncFunction("requestPinWidget") { promise: Promise ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        promise.resolve(false)
        return@AsyncFunction
      }
      val hostContext = appContext.currentActivity ?: context
      Handler(Looper.getMainLooper()).post {
        try {
          val manager = AppWidgetManager.getInstance(hostContext)
          val provider = ComponentName(hostContext, SwipeVaultWidgetProvider::class.java)
          if (!manager.isRequestPinAppWidgetSupported) {
            promise.resolve(false)
            return@post
          }

          // Pass a live RemoteViews preview so Samsung One UI & Android 12+ launchers render it properly
          val extras = Bundle().apply {
            putParcelable(
              AppWidgetManager.EXTRA_APPWIDGET_PREVIEW,
              SwipeVaultWidgetProvider.buildRemoteViews(hostContext)
            )
          }

          val pinnedCallbackIntent = Intent(hostContext, SwipeVaultWidgetProvider::class.java).apply {
            action = SwipeVaultWidgetProvider.ACTION_WIDGET_PINNED
          }
          val successCallback = PendingIntent.getBroadcast(
            hostContext,
            2001,
            pinnedCallbackIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
          )

          val accepted = manager.requestPinAppWidget(provider, extras, successCallback)
          promise.resolve(accepted)
        } catch (_: Exception) {
          promise.resolve(false)
        }
      }
    }
  }

  private fun fileToMap(file: File): Map<String, Any> {
    val isDir = file.isDirectory
    val ext = if (isDir) "" else file.extension.lowercase(Locale.US)
    val itemCount = if (isDir) (file.list()?.count { !it.startsWith(".") } ?: 0) else 0
    return mapOf(
      "name" to file.name,
      "path" to file.absolutePath,
      "uri" to Uri.fromFile(file).toString(),
      "isDirectory" to isDir,
      "size" to if (isDir) 0.0 else file.length().toDouble(),
      "modifiedAt" to file.lastModified().toDouble(),
      "extension" to ext,
      "category" to if (isDir) "folder" else classifyCategory(ext),
      "itemCount" to itemCount
    )
  }

  private fun classifyCategory(ext: String): String = when (ext) {
    "jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "bmp", "svg" -> "image"
    "mp4", "mkv", "mov", "webm", "avi", "3gp", "m4v" -> "video"
    "mp3", "wav", "m4a", "aac", "ogg", "flac", "opus" -> "audio"
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "md" -> "document"
    "apk", "apks", "xapk" -> "apk"
    "zip", "rar", "7z", "tar", "gz" -> "archive"
    else -> "other"
  }

  private fun classifyBucket(ext: String): String = when (classifyCategory(ext)) {
    "image" -> "images"
    "video" -> "videos"
    "audio" -> "audio"
    "document" -> "documents"
    "apk" -> "apks"
    "archive" -> "archives"
    else -> "other"
  }

  private fun computeDirSize(dir: File): Double {
    if (!dir.exists()) return 0.0
    var total = 0.0
    val files = dir.listFiles() ?: return 0.0
    for (f in files) {
      total += if (f.isDirectory) computeDirSize(f) else f.length().toDouble()
    }
    return total
  }

  private fun openPhotoStream(uriStr: String): InputStream? {
    return try {
      if (uriStr.startsWith("content://")) {
        context.contentResolver.openInputStream(Uri.parse(uriStr))
      } else {
        val cleanPath = if (uriStr.startsWith("file://")) {
          Uri.parse(uriStr).path ?: uriStr
        } else {
          uriStr
        }
        val file = File(cleanPath)
        if (file.exists() && file.canRead()) FileInputStream(file) else null
      }
    } catch (_: Exception) {
      null
    }
  }

  /**
   * Decodes a tiny downsampled RGB_565 thumbnail (<32 KB) to compute:
   *  - 64-bit perceptual difference hash (9x8 grayscale dHash -> 16-char hex)
   *  - Laplacian variance sharpness score on a 64x64 grayscale grid (lower = blurrier)
   */
  private fun analyzeSinglePhoto(uriStr: String): Pair<String, Double>? {
    var sampled: Bitmap? = null
    var blurBitmap: Bitmap? = null
    var hashBitmap: Bitmap? = null
    try {
      val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      openPhotoStream(uriStr)?.use { BitmapFactory.decodeStream(it, null, boundsOpts) }
        ?: return null

      val srcW = boundsOpts.outWidth
      val srcH = boundsOpts.outHeight
      if (srcW <= 0 || srcH <= 0) return null

      var sampleSize = 1
      val target = 96
      while ((srcW / (sampleSize * 2)) >= target && (srcH / (sampleSize * 2)) >= target) {
        sampleSize *= 2
      }

      val decodeOpts = BitmapFactory.Options().apply {
        inSampleSize = sampleSize
        inPreferredConfig = Bitmap.Config.RGB_565
      }
      sampled = openPhotoStream(uriStr)?.use { BitmapFactory.decodeStream(it, null, decodeOpts) }
        ?: return null

      // 1) 9x8 perceptual dHash
      hashBitmap = Bitmap.createScaledBitmap(sampled, 9, 8, true)
      val hashPixels = IntArray(9 * 8)
      hashBitmap.getPixels(hashPixels, 0, 9, 0, 0, 9, 8)
      val hashGray = IntArray(9 * 8) { idx ->
        val p = hashPixels[idx]
        val r = (p shr 16) and 0xFF
        val g = (p shr 8) and 0xFF
        val b = p and 0xFF
        (r * 299 + g * 587 + b * 114) / 1000
      }

      var hi = 0L
      var lo = 0L
      var bitIndex = 0
      for (y in 0 until 8) {
        val rowOffset = y * 9
        for (x in 0 until 8) {
          val bit = if (hashGray[rowOffset + x] > hashGray[rowOffset + x + 1]) 1L else 0L
          if (bitIndex < 32) {
            hi = (hi shl 1) or bit
          } else {
            lo = (lo shl 1) or bit
          }
          bitIndex++
        }
      }
      val dHash = String.format(Locale.US, "%08x%08x", hi and 0xFFFFFFFFL, lo and 0xFFFFFFFFL)

      // 2) 64x64 Laplacian variance blur score
      val bw = 64
      val bh = 64
      blurBitmap = Bitmap.createScaledBitmap(sampled, bw, bh, true)
      val blurPixels = IntArray(bw * bh)
      blurBitmap.getPixels(blurPixels, 0, bw, 0, 0, bw, bh)
      val gray = DoubleArray(bw * bh) { idx ->
        val p = blurPixels[idx]
        val r = (p shr 16) and 0xFF
        val g = (p shr 8) and 0xFF
        val b = p and 0xFF
        (r * 0.299) + (g * 0.587) + (b * 0.114)
      }

      var sum = 0.0
      var sumSq = 0.0
      var count = 0
      for (y in 1 until (bh - 1)) {
        val row = y * bw
        for (x in 1 until (bw - 1)) {
          val lap = (4.0 * gray[row + x]) -
            gray[row + x - 1] -
            gray[row + x + 1] -
            gray[row - bw + x] -
            gray[row + bw + x]
          sum += lap
          sumSq += lap * lap
          count++
        }
      }
      val mean = if (count > 0) sum / count else 0.0
      val variance = if (count > 0) max(0.0, (sumSq / count) - (mean * mean)) else 0.0
      val roundedScore = min(variance, 99999.0)

      return Pair(dHash, roundedScore)
    } catch (_: Exception) {
      return null
    } finally {
      if (hashBitmap != null && hashBitmap != sampled) hashBitmap.recycle()
      if (blurBitmap != null && blurBitmap != sampled) blurBitmap.recycle()
      sampled?.recycle()
    }
  }

  private fun clearDirectoryContents(dir: File): Double {
    if (!dir.exists()) return 0.0
    var freed = 0.0
    val children = dir.listFiles() ?: return 0.0
    for (child in children) {
      val size = if (child.isDirectory) computeDirSize(child) else child.length().toDouble()
      val deleted = if (child.isDirectory) child.deleteRecursively() else child.delete()
      if (deleted) {
        freed += size
      }
    }
    return freed
  }
}
