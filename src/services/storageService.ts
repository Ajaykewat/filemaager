import { Platform } from 'react-native';
import { Paths } from 'expo-file-system';
import {
  SwipeVaultNative,
  type JunkScanResult,
  type StorageStats,
} from 'swipevault-native';
import { formatBytes } from '@/utils/format';

export async function getDeviceStorageStats(): Promise<StorageStats> {
  if (Platform.OS === 'android' && SwipeVaultNative.isAvailable()) {
    const nativeStats = await SwipeVaultNative.getStorageStats();
    if (nativeStats) return nativeStats;
  }

  try {
    const totalBytes = Paths.totalDiskSpace;
    const freeBytes = Paths.availableDiskSpace;
    if (totalBytes > 0) {
      const usedBytes = Math.max(totalBytes - freeBytes, 0);
      const usedPercent = (usedBytes / totalBytes) * 100;
      return { totalBytes, freeBytes, usedBytes, usedPercent };
    }
  } catch {
    // Fallback for web preview
  }

  // Fallback synthetic readout for Web preview only
  const totalBytes = 128 * 1024 * 1024 * 1024;
  const usedBytes = 86.4 * 1024 * 1024 * 1024;
  const freeBytes = totalBytes - usedBytes;
  return {
    totalBytes,
    freeBytes,
    usedBytes,
    usedPercent: (usedBytes / totalBytes) * 100,
  };
}

export async function clearLocalAppCache(): Promise<number> {
  if (Platform.OS === 'android' && SwipeVaultNative.isAvailable()) {
    return SwipeVaultNative.clearAppCache();
  }

  let freed = 0;
  try {
    const cacheDir = Paths.cache;
    if (cacheDir.exists) {
      for (const entry of cacheDir.list()) {
        try {
          if ('size' in entry && typeof entry.size === 'number') {
            freed += entry.size;
          }
          entry.delete();
        } catch {
          // skip locked cache file
        }
      }
    }
  } catch {
    // ignore on web
  }
  return freed;
}

export function buildWidgetStatusMessage(
  stats: StorageStats,
  junkBytes: number,
  queuedDeleteCount: number,
  reclaimedBytes = 0
): string {
  if (queuedDeleteCount > 0) {
    return `${queuedDeleteCount} file${queuedDeleteCount === 1 ? '' : 's'} queued in Review Bin`;
  }
  if (junkBytes > 10 * 1024 * 1024) {
    return `${formatBytes(junkBytes)} junk & cache ready to clear`;
  }
  if (stats.usedPercent >= 85) {
    return `Storage ${Math.round(stats.usedPercent)}% full — clean now`;
  }
  if (reclaimedBytes >= 50 * 1024 * 1024) {
    return `${formatBytes(reclaimedBytes)} saved so far • Tap for Smart Clean`;
  }
  return `${formatBytes(stats.freeBytes)} remaining • Tap to tidy`;
}

export async function syncHomeWidget(params: {
  stats: StorageStats;
  junkScan: JunkScanResult | null;
  queuedDeleteCount: number;
  reclaimedBytes: number;
}): Promise<boolean> {
  if (Platform.OS !== 'android' || !SwipeVaultNative.isAvailable()) {
    return false;
  }

  const junkBytes = params.junkScan?.totalReclaimableBytes ?? 0;
  const statusMessage = buildWidgetStatusMessage(
    params.stats,
    junkBytes,
    params.queuedDeleteCount,
    params.reclaimedBytes
  );

  return SwipeVaultNative.syncWidgetData({
    usedBytes: params.stats.usedBytes,
    totalBytes: params.stats.totalBytes,
    junkBytes,
    queuedDeleteCount: params.queuedDeleteCount,
    reclaimedBytes: params.reclaimedBytes,
    statusMessage,
  });
}
