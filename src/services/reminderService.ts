import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import type { AppSettings, ReminderFrequency } from '@/types/media';
import { getDeviceStorageStats, syncHomeWidget } from '@/services/storageService';
import { loadReviewBin, loadSettings, loadTotalReclaimedBytes } from '@/db/database';
import { formatBytes } from '@/utils/format';

export const STORAGE_MONITOR_TASK = 'SWIPEVAULT_STORAGE_MONITOR_TASK';
export const CLEANUP_CHANNEL_ID = 'cleanup-reminders';

// Configure foreground presentation behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// Register background storage health monitor (runs periodically via Android WorkManager)
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(STORAGE_MONITOR_TASK)) {
  TaskManager.defineTask(STORAGE_MONITOR_TASK, async () => {
    try {
      const [stats, settings, bin, reclaimed] = await Promise.all([
        getDeviceStorageStats(),
        loadSettings(),
        loadReviewBin(),
        loadTotalReclaimedBytes(),
      ]);

      await syncHomeWidget({
        stats,
        junkScan: null,
        queuedDeleteCount: bin.length,
        reclaimedBytes: reclaimed,
      });

      if (
        settings.reminderFrequency !== 'off' &&
        stats.usedPercent >= settings.lowStorageThresholdPercent
      ) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: `Storage is ${Math.round(stats.usedPercent)}% full`,
            body: `Only ${formatBytes(stats.freeBytes)} left. Swipe through recent photos & clear junk to speed up your phone.`,
            data: { route: '/storage' },
          },
          trigger: null,
        });
      }

      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CLEANUP_CHANNEL_ID, {
    name: 'Storage & Cleanup Reminders',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: '#6366F1',
    description: 'Reminds you to clear unused media, junk files, and phone caches.',
  });
}

export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await ensureNotificationChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function scheduleCleanupReminders(settings: AppSettings): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await ensureNotificationChannel();

  // Cancel any existing recurring reminders before rescheduling
  await Notifications.cancelAllScheduledNotificationsAsync();

  const frequency: ReminderFrequency = settings.reminderFrequency;
  if (frequency === 'off') {
    await unregisterStorageMonitor();
    return true;
  }

  const granted = await requestNotificationPermissions();
  if (!granted) return false;

  if (frequency === 'daily') {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Daily 1-minute photo cleanup',
        body: 'Swipe through today’s screenshots, unused videos, and junk files to keep storage fast.',
        data: { route: '/' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: settings.reminderHour,
        minute: settings.reminderMinute,
        channelId: CLEANUP_CHANNEL_ID,
      },
    });
  } else if (frequency === 'every3days') {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Time to clear junk files & cache',
        body: 'Check your remaining storage and swipe away unneeded media in seconds.',
        data: { route: '/storage' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3 * 24 * 60 * 60,
        repeats: true,
        channelId: CLEANUP_CHANNEL_ID,
      },
    });
  } else {
    // Weekly (Sunday morning by default)
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Weekly Storage Checkup',
        body: 'Clear unused photos, large videos, and app caches to keep your phone running smoothly.',
        data: { route: '/storage' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: 1,
        hour: settings.reminderHour,
        minute: settings.reminderMinute,
        channelId: CLEANUP_CHANNEL_ID,
      },
    });
  }

  await registerStorageMonitor();
  return true;
}

export async function sendTestCleanupReminder(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await requestNotificationPermissions();
  if (!granted) return false;

  const stats = await getDeviceStorageStats();
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'SwipeVault Cleanup Reminder',
      body: `${formatBytes(stats.freeBytes)} remaining (${Math.round(stats.usedPercent)}% used). Tap to swipe & clear junk files!`,
      data: { route: '/storage' },
    },
    trigger: null,
  });
  return true;
}

export async function registerStorageMonitor(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
    await BackgroundTask.registerTaskAsync(STORAGE_MONITOR_TASK, {
      minimumInterval: 60 * 12, // 12 hours in minutes
    });
  } catch {
    // Background tasks require a development/production build (not Expo Go)
  }
}

export async function unregisterStorageMonitor(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await BackgroundTask.unregisterTaskAsync(STORAGE_MONITOR_TASK);
  } catch {
    // ignore if not registered
  }
}
