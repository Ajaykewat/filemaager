import { requireOptionalNativeModule } from 'expo-modules-core';

export interface StorageStats {
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
}

export interface FileEntry {
  name: string;
  path: string;
  uri: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
  extension: string;
  category: 'folder' | 'image' | 'video' | 'audio' | 'document' | 'apk' | 'archive' | 'other';
  itemCount: number;
}

export interface CategoryStat {
  bytes: number;
  count: number;
}

export interface JunkScanResult {
  largeFiles: FileEntry[];
  tempJunkFiles: FileEntry[];
  emptyFolders: FileEntry[];
  apkFiles: FileEntry[];
  appCacheBytes: number;
  totalReclaimableBytes: number;
  scannedFileCount: number;
  categories: {
    images: CategoryStat;
    videos: CategoryStat;
    audio: CategoryStat;
    documents: CategoryStat;
    apks: CategoryStat;
    archives: CategoryStat;
    other: CategoryStat;
  };
}

export interface DeleteResult {
  deletedCount: number;
  freedBytes: number;
  failedPaths: string[];
}

export interface WidgetSyncPayload {
  usedBytes: number;
  totalBytes: number;
  junkBytes: number;
  queuedDeleteCount: number;
  reclaimedBytes: number;
  statusMessage: string;
}

export interface PhotoAnalysisInput {
  id: string;
  uri: string;
}

export interface PhotoAnalysisOutput {
  id: string;
  dHash: string;
  blurScore: number;
  ok: boolean;
}

interface SwipeVaultNativeModuleSpec {
  getStorageStats(): Promise<StorageStats>;
  hasAllFilesAccess(): boolean;
  requestAllFilesAccess(): Promise<boolean>;
  openAndroidStorageSettings(): Promise<boolean>;
  getRootStoragePath(): string;
  listDirectory(dirPath: string): Promise<FileEntry[]>;
  scanJunkAndLargeFiles(minLargeBytes: number): Promise<JunkScanResult>;
  deleteFiles(paths: string[]): Promise<DeleteResult>;
  createFolder(parentPath: string, name: string): Promise<boolean>;
  renameFile(filePath: string, newName: string): Promise<string>;
  clearAppCache(): Promise<number>;
  syncWidgetData(payload: WidgetSyncPayload): Promise<boolean>;
  getPinnedWidgetCount(): number;
  requestPinWidget(): Promise<boolean>;
  analyzePhotos(items: PhotoAnalysisInput[]): Promise<PhotoAnalysisOutput[]>;
}

const NativeModule = requireOptionalNativeModule<SwipeVaultNativeModuleSpec>('SwipeVaultNative');

export const isSwipeVaultNativeAvailable = NativeModule !== null;

export const SwipeVaultNative = {
  isAvailable: (): boolean => NativeModule !== null,

  getStorageStats: async (): Promise<StorageStats | null> => {
    if (!NativeModule) return null;
    return NativeModule.getStorageStats();
  },

  hasAllFilesAccess: (): boolean => {
    if (!NativeModule) return false;
    return NativeModule.hasAllFilesAccess();
  },

  requestAllFilesAccess: async (): Promise<boolean> => {
    if (!NativeModule) return false;
    return NativeModule.requestAllFilesAccess();
  },

  openAndroidStorageSettings: async (): Promise<boolean> => {
    if (!NativeModule) return false;
    return NativeModule.openAndroidStorageSettings();
  },

  getRootStoragePath: (): string => {
    if (!NativeModule) return '/storage/emulated/0';
    return NativeModule.getRootStoragePath();
  },

  listDirectory: async (dirPath: string): Promise<FileEntry[]> => {
    if (!NativeModule) return [];
    return NativeModule.listDirectory(dirPath);
  },

  scanJunkAndLargeFiles: async (minLargeBytes = 50 * 1024 * 1024): Promise<JunkScanResult | null> => {
    if (!NativeModule) return null;
    return NativeModule.scanJunkAndLargeFiles(minLargeBytes);
  },

  deleteFiles: async (paths: string[]): Promise<DeleteResult> => {
    if (!NativeModule) {
      return { deletedCount: 0, freedBytes: 0, failedPaths: paths };
    }
    return NativeModule.deleteFiles(paths);
  },

  createFolder: async (parentPath: string, name: string): Promise<boolean> => {
    if (!NativeModule) return false;
    return NativeModule.createFolder(parentPath, name);
  },

  renameFile: async (filePath: string, newName: string): Promise<string | null> => {
    if (!NativeModule) return null;
    return NativeModule.renameFile(filePath, newName);
  },

  clearAppCache: async (): Promise<number> => {
    if (!NativeModule) return 0;
    return NativeModule.clearAppCache();
  },

  syncWidgetData: async (payload: WidgetSyncPayload): Promise<boolean> => {
    if (!NativeModule) return false;
    return NativeModule.syncWidgetData(payload);
  },

  getPinnedWidgetCount: (): number => {
    if (!NativeModule) return 0;
    try {
      return NativeModule.getPinnedWidgetCount();
    } catch {
      return 0;
    }
  },

  requestPinWidget: async (): Promise<boolean> => {
    if (!NativeModule) return false;
    return NativeModule.requestPinWidget();
  },

  analyzePhotos: async (items: PhotoAnalysisInput[]): Promise<PhotoAnalysisOutput[]> => {
    if (!NativeModule || typeof NativeModule.analyzePhotos !== 'function') {
      return [];
    }
    return NativeModule.analyzePhotos(items);
  },
};
