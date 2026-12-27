export type SwipeCategory =
  | 'all'
  | 'photos'
  | 'videos'
  | 'whatsapp'
  | 'screenshots'
  | 'old_screenshots'
  | 'on_this_day'
  | 'large_videos'
  | 'recent';

export interface MonthBucket {
  key: string;
  label: string;
  shortLabel: string;
  year: number;
  month: number; // 0-indexed (0 = Jan)
  startMs: number;
  endMs: number;
}

export type MediaItemKind = 'image' | 'video' | 'file';

export interface SwipeMediaItem {
  id: string;
  uri: string;
  filename: string;
  mediaType: 'image' | 'video';
  width: number;
  height: number;
  duration: number;
  creationTime: number;
  modificationTime: number;
  sizeBytes: number;
  albumName?: string;
  isSystemFavorite?: boolean;
  isDemo?: boolean;
}

export interface MediaFlags {
  assetId: string;
  uri: string;
  filename: string;
  mediaType: 'image' | 'video';
  sizeBytes: number;
  liked: boolean;
  bookmarked: boolean;
  kept: boolean;
  savedAlbum: string | null;
  updatedAt: number;
}

export interface ReviewBinItem {
  id: string;
  source: 'media' | 'filesystem';
  uri: string;
  filePath: string | null;
  filename: string;
  mediaType: MediaItemKind;
  sizeBytes: number;
  width: number;
  height: number;
  duration: number;
  queuedAt: number;
}

export interface CleanupRecord {
  id: number;
  filesDeleted: number;
  bytesFreed: number;
  category: string;
  createdAt: number;
}

export interface VaultItem {
  id: string;
  originalAssetId: string | null;
  filename: string;
  mediaType: 'image' | 'video';
  vaultUri: string;
  sizeBytes: number;
  addedAt: number;
}

export type ReminderFrequency = 'off' | 'daily' | 'every3days' | 'weekly';

export interface AppSettings {
  reminderFrequency: ReminderFrequency;
  reminderHour: number;
  reminderMinute: number;
  lowStorageThresholdPercent: number;
  hapticsEnabled: boolean;
  autoPlayVideos: boolean;
  shakeToReportEnabled: boolean;
  vaultAutoLockOnBackground: boolean;
  defaultGalleryAlbum: string;
  hasCompletedOnboarding: boolean;
  lastReviewPromptAt: number;
}

export interface SwipeHistoryEntry {
  item: SwipeMediaItem;
  action: 'delete' | 'keep';
}

export const DEFAULT_SETTINGS: AppSettings = {
  reminderFrequency: 'weekly',
  reminderHour: 10,
  reminderMinute: 0,
  lowStorageThresholdPercent: 85,
  hapticsEnabled: true,
  autoPlayVideos: true,
  shakeToReportEnabled: true,
  vaultAutoLockOnBackground: true,
  defaultGalleryAlbum: 'SwipeVault Picks',
  hasCompletedOnboarding: false,
  lastReviewPromptAt: 0,
};
