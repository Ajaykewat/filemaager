import { create } from 'zustand';
import * as Haptics from 'expo-haptics';
import {
  SwipeVaultNative,
  type FileEntry,
  type JunkScanResult,
  type StorageStats,
} from 'swipevault-native';
import {
  clearAllReviewBin,
  deleteMediaFlags,
  initDatabase,
  loadAllFlags,
  loadCleanupHistory,
  loadReviewBin,
  loadSettings,
  loadTotalReclaimedBytes,
  recordCleanupEvent,
  removeReviewBinItems,
  saveSetting,
  upsertMediaFlags,
  upsertReviewBinItem,
} from '@/db/database';
import {
  batchDeleteMediaAssets,
  invalidateMediaCache,
  saveMediaToGalleryAlbum,
  toggleSystemFavorite,
} from '@/services/mediaService';
import {
  clearLocalAppCache,
  getDeviceStorageStats,
  syncHomeWidget,
} from '@/services/storageService';
import { scheduleCleanupReminders } from '@/services/reminderService';
import { logAnalyticsEvent } from '@/services/firebaseService';
import { measurePerformance } from '@/services/perfService';
import {
  loadPersistedAdminAccess,
  persistAdminAccess,
  verifyAdminPassword,
} from '@/services/adminAuthService';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CleanupRecord,
  type MediaFlags,
  type ReviewBinItem,
  type SwipeHistoryEntry,
  type SwipeMediaItem,
} from '@/types/media';
import type { AppDialogConfig } from '@/components/AppDialogModal';

interface AppState {
  initialized: boolean;
  storageStats: StorageStats | null;
  junkScan: JunkScanResult | null;
  isScanningJunk: boolean;
  allFilesAccess: boolean;
  flags: Record<string, MediaFlags>;
  reviewBin: ReviewBinItem[];
  cleanupHistory: CleanupRecord[];
  totalReclaimedBytes: number;
  settings: AppSettings;
  swipeUndoStack: SwipeHistoryEntry[];
  toastMessage: string | null;
  activeDialog: AppDialogConfig | null;
  adminUnlocked: boolean;
  videosMuted: boolean;

  initialize: () => Promise<void>;
  unlockAdminMode: (password: string) => Promise<boolean>;
  lockAdminMode: () => void;
  toggleVideosMuted: () => void;
  showDialog: (config: AppDialogConfig) => void;
  hideDialog: () => void;
  refreshStorage: () => Promise<void>;
  runJunkScan: () => Promise<JunkScanResult | null>;
  refreshAllFilesPermission: () => void;

  queueMediaForDeletion: (item: SwipeMediaItem) => Promise<void>;
  queueFileForDeletion: (entry: FileEntry) => Promise<void>;
  markMediaKept: (item: SwipeMediaItem) => Promise<void>;
  undoLastSwipe: () => Promise<SwipeHistoryEntry | null>;

  toggleLike: (item: SwipeMediaItem) => Promise<void>;
  toggleBookmark: (item: SwipeMediaItem) => Promise<void>;
  saveToGallery: (item: SwipeMediaItem, albumName?: string) => Promise<boolean>;

  restoreFromReviewBin: (id: string) => Promise<void>;
  restoreAllReviewBin: () => Promise<void>;
  commitReviewBinDeletion: () => Promise<{ deletedCount: number; freedBytes: number }>;

  clearAppCacheNow: () => Promise<number>;
  deleteJunkFilesNow: (files: FileEntry[], label: string) => Promise<{ deletedCount: number; freedBytes: number }>;

  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  syncWidgetNow: () => Promise<boolean>;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  storageStats: null,
  junkScan: null,
  isScanningJunk: false,
  allFilesAccess: false,
  flags: {},
  reviewBin: [],
  cleanupHistory: [],
  totalReclaimedBytes: 0,
  settings: DEFAULT_SETTINGS,
  swipeUndoStack: [],
  toastMessage: null,
  activeDialog: null,
  adminUnlocked: false,
  videosMuted: true,

  showDialog: (config: AppDialogConfig) => set({ activeDialog: config }),
  hideDialog: () => set({ activeDialog: null }),

  toggleVideosMuted: () => {
    set((state) => ({ videosMuted: !state.videosMuted }));
  },

  unlockAdminMode: async (password: string) => {
    const ok = await verifyAdminPassword(password);
    if (ok) {
      set({ adminUnlocked: true });
      await persistAdminAccess(true);
      get().showToast('Admin Access unlocked & saved');
    }
    return ok;
  },

  lockAdminMode: () => {
    set({ adminUnlocked: false });
    persistAdminAccess(false).catch(() => {});
    get().showToast('Admin Access locked');
  },

  showToast: (msg: string) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage: msg });
    toastTimer = setTimeout(() => {
      set({ toastMessage: null });
    }, 2600);
  },

  clearToast: () => set({ toastMessage: null }),

  initialize: async () => {
    if (get().initialized) return;
    await measurePerformance('app_sqlite_and_storage_init', async () => {
      await initDatabase();
      const [
        flags,
        reviewBin,
        cleanupHistory,
        totalReclaimedBytes,
        settings,
        storageStats,
        persistedAdmin,
      ] = await Promise.all([
        loadAllFlags(),
        loadReviewBin(),
        loadCleanupHistory(),
        loadTotalReclaimedBytes(),
        loadSettings(),
        getDeviceStorageStats(),
        loadPersistedAdminAccess(),
      ]);

      const allFilesAccess = SwipeVaultNative.hasAllFilesAccess();

      set({
        initialized: true,
        flags,
        reviewBin,
        cleanupHistory,
        totalReclaimedBytes,
        settings,
        storageStats,
        allFilesAccess,
        adminUnlocked: persistedAdmin,
      });

      await syncHomeWidget({
        stats: storageStats,
        junkScan: null,
        queuedDeleteCount: reviewBin.length,
        reclaimedBytes: totalReclaimedBytes,
      });
    });
  },

  refreshStorage: async () => {
    const stats = await getDeviceStorageStats();
    const allFilesAccess = SwipeVaultNative.hasAllFilesAccess();
    set({ storageStats: stats, allFilesAccess });
    await syncHomeWidget({
      stats,
      junkScan: get().junkScan,
      queuedDeleteCount: get().reviewBin.length,
      reclaimedBytes: get().totalReclaimedBytes,
    });
  },

  refreshAllFilesPermission: () => {
    set({ allFilesAccess: SwipeVaultNative.hasAllFilesAccess() });
  },

  runJunkScan: async () => {
    if (get().isScanningJunk) return get().junkScan;
    set({ isScanningJunk: true });
    try {
      return await measurePerformance('storage_deep_junk_scan', async () => {
        const scan = await SwipeVaultNative.scanJunkAndLargeFiles(50 * 1024 * 1024);
        const stats = await getDeviceStorageStats();
        set({ junkScan: scan, storageStats: stats, isScanningJunk: false });
        await syncHomeWidget({
          stats,
          junkScan: scan,
          queuedDeleteCount: get().reviewBin.length,
          reclaimedBytes: get().totalReclaimedBytes,
        });
        return scan;
      });
    } catch {
      set({ isScanningJunk: false });
      return null;
    }
  },

  queueMediaForDeletion: async (item) => {
    if (get().settings.hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    const binItem: ReviewBinItem = {
      id: item.id,
      source: 'media',
      uri: item.uri,
      filePath: item.uri.startsWith('file://') ? item.uri.replace('file://', '') : null,
      filename: item.filename,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      width: item.width,
      height: item.height,
      duration: item.duration,
      queuedAt: Date.now(),
    };
    await upsertReviewBinItem(binItem);
    const updatedBin = [binItem, ...get().reviewBin.filter((x) => x.id !== binItem.id)];
    const undoStack = [{ item, action: 'delete' as const }, ...get().swipeUndoStack.slice(0, 29)];
    set({ reviewBin: updatedBin, swipeUndoStack: undoStack });
    get().syncWidgetNow().catch(() => {});
  },

  queueFileForDeletion: async (entry) => {
    if (get().settings.hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const mediaType =
      entry.category === 'image' ? 'image' : entry.category === 'video' ? 'video' : 'file';
    const binItem: ReviewBinItem = {
      id: `fs:${entry.path}`,
      source: 'filesystem',
      uri: entry.uri,
      filePath: entry.path,
      filename: entry.name,
      mediaType,
      sizeBytes: entry.size,
      width: 0,
      height: 0,
      duration: 0,
      queuedAt: Date.now(),
    };
    await upsertReviewBinItem(binItem);
    const updatedBin = [binItem, ...get().reviewBin.filter((x) => x.id !== binItem.id)];
    set({ reviewBin: updatedBin });
    get().showToast(`Queued "${entry.name}" to Review Bin`);
    get().syncWidgetNow().catch(() => {});
  },

  markMediaKept: async (item) => {
    if (get().settings.hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const existing = get().flags[item.id];
    const nextFlag: MediaFlags = {
      assetId: item.id,
      uri: item.uri,
      filename: item.filename,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      liked: existing?.liked ?? Boolean(item.isSystemFavorite),
      bookmarked: existing?.bookmarked ?? false,
      kept: true,
      savedAlbum: existing?.savedAlbum ?? null,
      updatedAt: Date.now(),
    };
    await upsertMediaFlags(nextFlag);
    const undoStack = [{ item, action: 'keep' as const }, ...get().swipeUndoStack.slice(0, 29)];
    set({
      flags: { ...get().flags, [item.id]: nextFlag },
      swipeUndoStack: undoStack,
    });
  },

  undoLastSwipe: async () => {
    const stack = get().swipeUndoStack;
    if (stack.length === 0) return null;
    const [last, ...rest] = stack;
    if (get().settings.hapticsEnabled) {
      Haptics.selectionAsync().catch(() => {});
    }

    if (last.action === 'delete') {
      await removeReviewBinItems([last.item.id]);
      set({
        reviewBin: get().reviewBin.filter((x) => x.id !== last.item.id),
        swipeUndoStack: rest,
      });
      get().syncWidgetNow().catch(() => {});
    } else {
      const existing = get().flags[last.item.id];
      if (existing) {
        const reverted: MediaFlags = { ...existing, kept: false, updatedAt: Date.now() };
        await upsertMediaFlags(reverted);
        set({
          flags: { ...get().flags, [last.item.id]: reverted },
          swipeUndoStack: rest,
        });
      } else {
        set({ swipeUndoStack: rest });
      }
    }
    get().showToast(`Undid ${last.action === 'delete' ? 'delete' : 'keep'}`);
    return last;
  },

  toggleLike: async (item) => {
    const existing = get().flags[item.id];
    const nextLiked = !(existing?.liked ?? Boolean(item.isSystemFavorite));
    if (get().settings.hapticsEnabled) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const nextFlag: MediaFlags = {
      assetId: item.id,
      uri: item.uri,
      filename: item.filename,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      liked: nextLiked,
      bookmarked: existing?.bookmarked ?? false,
      kept: existing?.kept ?? false,
      savedAlbum: existing?.savedAlbum ?? null,
      updatedAt: Date.now(),
    };
    await upsertMediaFlags(nextFlag);
    set({ flags: { ...get().flags, [item.id]: nextFlag } });
    if (!item.isDemo) {
      toggleSystemFavorite(item.id, nextLiked).catch(() => {});
    }
  },

  toggleBookmark: async (item) => {
    const existing = get().flags[item.id];
    const nextBookmarked = !(existing?.bookmarked ?? false);
    if (get().settings.hapticsEnabled) {
      Haptics.selectionAsync().catch(() => {});
    }
    const nextFlag: MediaFlags = {
      assetId: item.id,
      uri: item.uri,
      filename: item.filename,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      liked: existing?.liked ?? Boolean(item.isSystemFavorite),
      bookmarked: nextBookmarked,
      kept: existing?.kept ?? false,
      savedAlbum: existing?.savedAlbum ?? null,
      updatedAt: Date.now(),
    };
    await upsertMediaFlags(nextFlag);
    set({ flags: { ...get().flags, [item.id]: nextFlag } });
    get().showToast(nextBookmarked ? 'Saved to Bookmarks' : 'Removed from Bookmarks');
  },

  saveToGallery: async (item, albumName) => {
    const targetAlbum = albumName ?? get().settings.defaultGalleryAlbum;
    const ok = item.isDemo ? true : await saveMediaToGalleryAlbum(item.id, targetAlbum, item.uri);
    if (ok) {
      const existing = get().flags[item.id];
      const nextFlag: MediaFlags = {
        assetId: item.id,
        uri: item.uri,
        filename: item.filename,
        mediaType: item.mediaType,
        sizeBytes: item.sizeBytes,
        liked: existing?.liked ?? Boolean(item.isSystemFavorite),
        bookmarked: true,
        kept: true,
        savedAlbum: targetAlbum,
        updatedAt: Date.now(),
      };
      await upsertMediaFlags(nextFlag);
      set({ flags: { ...get().flags, [item.id]: nextFlag } });
      get().showToast(`Saved to "${targetAlbum}" album`);
    } else {
      get().showToast('Could not save to gallery album');
    }
    return ok;
  },

  restoreFromReviewBin: async (id) => {
    await removeReviewBinItems([id]);
    set({ reviewBin: get().reviewBin.filter((item) => item.id !== id) });
    get().syncWidgetNow().catch(() => {});
  },

  restoreAllReviewBin: async () => {
    await clearAllReviewBin();
    set({ reviewBin: [], swipeUndoStack: [] });
    get().showToast('Restored all items from Review Bin');
    get().syncWidgetNow().catch(() => {});
  },

  commitReviewBinDeletion: async () => {
    const items = get().reviewBin;
    if (items.length === 0) return { deletedCount: 0, freedBytes: 0 };

    const mediaItems = items.filter((i) => i.source === 'media');
    const fsItems = items.filter((i) => i.source === 'filesystem' && i.filePath);

    let deletedCount = 0;
    let freedBytes = 0;
    const successfullyDeletedIds: string[] = [];

    if (mediaItems.length > 0) {
      await batchDeleteMediaAssets(mediaItems.map((i) => i.id));
      invalidateMediaCache();
      deletedCount += mediaItems.length;
      freedBytes += mediaItems.reduce((sum, i) => sum + i.sizeBytes, 0);
      successfullyDeletedIds.push(...mediaItems.map((i) => i.id));
    }

    if (fsItems.length > 0) {
      const paths = fsItems.map((i) => i.filePath!).filter(Boolean);
      const fsResult = await SwipeVaultNative.deleteFiles(paths);
      deletedCount += fsResult.deletedCount;
      freedBytes += fsResult.freedBytes;
      const failedSet = new Set(fsResult.failedPaths);
      for (const item of fsItems) {
        if (item.filePath && !failedSet.has(item.filePath)) {
          successfullyDeletedIds.push(item.id);
        }
      }
    }

    await removeReviewBinItems(successfullyDeletedIds);
    await deleteMediaFlags(successfullyDeletedIds);

    let newHistory = get().cleanupHistory;
    let newTotal = get().totalReclaimedBytes;
    if (deletedCount > 0) {
      const record = await recordCleanupEvent(deletedCount, freedBytes, 'Swipe Review Bin');
      newHistory = [record, ...newHistory].slice(0, 30);
      newTotal += freedBytes;
      logAnalyticsEvent('cleanup_completed', {
        source: 'review_bin',
        files_deleted: deletedCount,
        mb_freed: Math.round(freedBytes / (1024 * 1024)),
      }).catch(() => {});
    }

    const remainingBin = get().reviewBin.filter((i) => !successfullyDeletedIds.includes(i.id));
    const freshStats = await getDeviceStorageStats();
    const nextFlags = { ...get().flags };
    for (const id of successfullyDeletedIds) {
      delete nextFlags[id];
    }

    set({
      reviewBin: remainingBin,
      flags: nextFlags,
      cleanupHistory: newHistory,
      totalReclaimedBytes: newTotal,
      storageStats: freshStats,
      swipeUndoStack: [],
    });

    await syncHomeWidget({
      stats: freshStats,
      junkScan: get().junkScan,
      queuedDeleteCount: remainingBin.length,
      reclaimedBytes: newTotal,
    });

    return { deletedCount, freedBytes };
  },

  clearAppCacheNow: async () => {
    const freedBytes = await clearLocalAppCache();
    let newHistory = get().cleanupHistory;
    let newTotal = get().totalReclaimedBytes;
    if (freedBytes > 0) {
      const rec = await recordCleanupEvent(1, freedBytes, 'App Cache');
      newHistory = [rec, ...newHistory].slice(0, 30);
      newTotal += freedBytes;
    }
    const freshStats = await getDeviceStorageStats();
    set({
      cleanupHistory: newHistory,
      totalReclaimedBytes: newTotal,
      storageStats: freshStats,
    });
    await syncHomeWidget({
      stats: freshStats,
      junkScan: get().junkScan,
      queuedDeleteCount: get().reviewBin.length,
      reclaimedBytes: newTotal,
    });
    return freedBytes;
  },

  deleteJunkFilesNow: async (files, label) => {
    const paths = files.map((f) => f.path);
    const res = await SwipeVaultNative.deleteFiles(paths);
    let newHistory = get().cleanupHistory;
    let newTotal = get().totalReclaimedBytes;
    if (res.deletedCount > 0) {
      const rec = await recordCleanupEvent(res.deletedCount, res.freedBytes, label);
      newHistory = [rec, ...newHistory].slice(0, 30);
      newTotal += res.freedBytes;
    }
    const freshStats = await getDeviceStorageStats();
    set({
      cleanupHistory: newHistory,
      totalReclaimedBytes: newTotal,
      storageStats: freshStats,
    });
    await syncHomeWidget({
      stats: freshStats,
      junkScan: get().junkScan,
      queuedDeleteCount: get().reviewBin.length,
      reclaimedBytes: newTotal,
    });
    return { deletedCount: res.deletedCount, freedBytes: res.freedBytes };
  },

  updateSetting: async (key, value) => {
    await saveSetting(key, value);
    const nextSettings: AppSettings = { ...get().settings, [key]: value };
    set({ settings: nextSettings });
    if (
      key === 'reminderFrequency' ||
      key === 'reminderHour' ||
      key === 'reminderMinute' ||
      key === 'lowStorageThresholdPercent'
    ) {
      await scheduleCleanupReminders(nextSettings);
    }
  },

  syncWidgetNow: async () => {
    const stats = get().storageStats ?? (await getDeviceStorageStats());
    return syncHomeWidget({
      stats,
      junkScan: get().junkScan,
      queuedDeleteCount: get().reviewBin.length,
      reclaimedBytes: get().totalReclaimedBytes,
    });
  },
}));
