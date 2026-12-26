package com.swipevault.nativebridge

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.StatFs
import android.widget.RemoteViews
import java.util.Locale

class SwipeVaultWidgetProvider : AppWidgetProvider() {

  override fun onEnabled(context: Context) {
    super.onEnabled(context)
    updateAllWidgets(context)
  }

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  override fun onAppWidgetOptionsChanged(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int,
    newOptions: Bundle
  ) {
    super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
    updateWidget(context, appWidgetManager, appWidgetId)
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == ACTION_REFRESH || intent.action == ACTION_WIDGET_PINNED) {
      updateAllWidgets(context)
    }
  }

  companion object {
    const val PREFS_NAME = "swipevault_widget_prefs"
    const val ACTION_REFRESH = "com.swipevault.ACTION_WIDGET_REFRESH"
    const val ACTION_WIDGET_PINNED = "com.swipevault.ACTION_WIDGET_PINNED"

    const val KEY_USED_BYTES = "used_bytes"
    const val KEY_TOTAL_BYTES = "total_bytes"
    const val KEY_JUNK_BYTES = "junk_bytes"
    const val KEY_QUEUED_COUNT = "queued_count"
    const val KEY_RECLAIMED_BYTES = "reclaimed_bytes"
    const val KEY_STATUS_MESSAGE = "status_message"
    const val KEY_UPDATED_AT = "updated_at"

    fun getPinnedWidgetCount(context: Context): Int {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, SwipeVaultWidgetProvider::class.java))
      return ids.size
    }

    fun updateAllWidgets(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val component = ComponentName(context, SwipeVaultWidgetProvider::class.java)
      val ids = manager.getAppWidgetIds(component)
      for (id in ids) {
        updateWidget(context, manager, id)
      }
    }

    fun triggerRefresh(context: Context) {
      // Directly update all pinned widgets immediately (immune to Android 8+ broadcast throttling)
      updateAllWidgets(context)
      // Also notify via explicit component broadcast for launcher hosts listening on updates
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, SwipeVaultWidgetProvider::class.java))
      if (ids.isNotEmpty()) {
        val intent = Intent(context, SwipeVaultWidgetProvider::class.java).apply {
          action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
          putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
      }
    }

    fun buildRemoteViews(context: Context): RemoteViews {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

      // Always read live disk stats via StatFs so the widget stays accurate even offline
      val stat = StatFs(Environment.getDataDirectory().path)
      val totalBytes = stat.totalBytes.coerceAtLeast(1L)
      val freeBytes = stat.availableBytes.coerceAtLeast(0L)
      val usedBytes = (totalBytes - freeBytes).coerceAtLeast(0L)
      val usedPercent = ((usedBytes * 100L) / totalBytes).toInt().coerceIn(0, 100)

      val junkBytes = prefs.getLong(KEY_JUNK_BYTES, 0L)
      val queuedCount = prefs.getInt(KEY_QUEUED_COUNT, 0)
      val customMsg = prefs.getString(KEY_STATUS_MESSAGE, null)

      val reminderText = when {
        queuedCount > 0 -> "$queuedCount files waiting in Review Bin"
        junkBytes > 10 * 1024 * 1024 -> "${formatBytes(junkBytes)} junk & cache ready to clear"
        usedPercent >= 85 -> "Storage almost full — swipe to free space"
        !customMsg.isNullOrBlank() -> customMsg
        else -> "Keep your phone fast — quick cleanup"
      }

      val statusBadge = when {
        usedPercent >= 85 -> "LOW SPACE"
        usedPercent >= 70 -> "CLEANUP DUE"
        else -> "HEALTHY"
      }

      val views = RemoteViews(context.packageName, R.layout.widget_swipevault)
      views.setTextViewText(R.id.widget_status_badge, statusBadge)
      views.setTextViewText(R.id.widget_free_space, "${formatBytes(freeBytes)} free")
      views.setTextViewText(
        R.id.widget_storage_detail,
        "${formatBytes(usedBytes)} used of ${formatBytes(totalBytes)} ($usedPercent%)"
      )
      views.setTextViewText(R.id.widget_reminder_text, reminderText)
      views.setProgressBar(R.id.widget_storage_progress, 100, usedPercent, false)

      val scheme = when {
        context.packageName.endsWith(".dev") -> "swipevault-dev"
        context.packageName.endsWith(".beta") -> "swipevault-beta"
        else -> "swipevault"
      }

      // Deep-link Clear Junk -> Storage Dashboard
      val cleanIntent = createLaunchIntent(context, "$scheme://storage")
      val cleanPending = PendingIntent.getActivity(
        context,
        1001,
        cleanIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_btn_clean, cleanPending)

      // Deep-link Swipe Clean -> Main Swipe Feed
      val swipeIntent = createLaunchIntent(context, "$scheme://")
      val swipePending = PendingIntent.getActivity(
        context,
        1002,
        swipeIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_btn_swipe, swipePending)
      views.setOnClickPendingIntent(R.id.widget_root, swipePending)

      return views
    }

    private fun createLaunchIntent(context: Context, deepLinkUri: String): Intent {
      val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUri)).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      }
      return if (viewIntent.resolveActivity(context.packageManager) != null) {
        viewIntent
      } else {
        (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: viewIntent).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
      }
    }

    private fun updateWidget(
      context: Context,
      appWidgetManager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val views = buildRemoteViews(context)
      appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    private fun formatBytes(bytes: Long): String {
      if (bytes <= 0L) return "0 MB"
      val gb = 1024.0 * 1024.0 * 1024.0
      val mb = 1024.0 * 1024.0
      return when {
        bytes >= gb -> String.format(Locale.US, "%.1f GB", bytes / gb)
        bytes >= mb -> String.format(Locale.US, "%.0f MB", bytes / mb)
        else -> String.format(Locale.US, "%.0f KB", bytes / 1024.0)
      }
    }
  }
}
