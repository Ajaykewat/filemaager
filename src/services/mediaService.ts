import { Platform } from 'react-native';
import {
  Album,
  Asset,
  AssetField,
  MediaType,
  Query,
  getPermissionsAsync,
  requestPermissionsAsync,
  type AlbumMetadata,
} from 'expo-media-library';
import type { SwipeCategory, SwipeMediaItem } from '@/types/media';

export interface MediaFeedPage {
  items: SwipeMediaItem[];
  hasMore: boolean;
  nextOffset: number;
  cachedAt: number;
}

const FEED_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHED_TABS = 4;
const MAX_CACHED_ITEMS_PER_TAB = 120;
const HYDRATE_CHUNK_SIZE = 8;

const feedPageCache = new Map<string, MediaFeedPage>();
let cachedAlbums: AlbumMetadata[] | null = null;
const albumHandleCache = new Map<string, Album>();

export function getCachedMediaFeed(key: string): MediaFeedPage | null {
  const entry = feedPageCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > FEED_CACHE_TTL_MS) {
    feedPageCache.delete(key);
    return null;
  }
  // Refresh LRU order
  feedPageCache.delete(key);
  feedPageCache.set(key, entry);
  return entry;
}

export function setCachedMediaFeed(
  key: string,
  items: SwipeMediaItem[],
  hasMore: boolean,
  nextOffset: number
): void {
  if (feedPageCache.has(key)) {
    feedPageCache.delete(key);
  }
  const boundedItems = items.slice(0, MAX_CACHED_ITEMS_PER_TAB);
  feedPageCache.set(key, {
    items: boundedItems,
    hasMore: hasMore || items.length > MAX_CACHED_ITEMS_PER_TAB,
    nextOffset: Math.min(nextOffset, boundedItems.length),
    cachedAt: Date.now(),
  });
  // Evict least-recently-used tab caches to keep RAM flat on huge libraries
  while (feedPageCache.size > MAX_CACHED_TABS) {
    const oldestKey = feedPageCache.keys().next().value;
    if (oldestKey) feedPageCache.delete(oldestKey);
    else break;
  }
}

export function invalidateMediaCache(key?: string): void {
  if (key) {
    feedPageCache.delete(key);
  } else {
    feedPageCache.clear();
    cachedAlbums = null;
    albumHandleCache.clear();
  }
}

/**
 * Returns instant pre-filtered items from the already-loaded `cat:all` cache
 * so switching All -> Photos / Videos / Recent / Large Videos paints on frame 0
 * while deeper paginated records hydrate in the background.
 */
export function getQuickSeedFromAllCache(category: SwipeCategory): SwipeMediaItem[] {
  const allEntry = getCachedMediaFeed('cat:all');
  if (!allEntry || allEntry.items.length === 0) return [];

  if (category === 'all') return allEntry.items;
  if (category === 'photos') {
    return allEntry.items.filter((i) => i.mediaType === 'image');
  }
  if (category === 'videos') {
    return allEntry.items.filter((i) => i.mediaType === 'video');
  }
  if (category === 'large_videos') {
    return allEntry.items.filter((i) => i.mediaType === 'video' && i.duration >= 15);
  }
  if (category === 'screenshots') {
    return allEntry.items.filter(
      (i) =>
        i.mediaType === 'image' &&
        (i.filename.toLowerCase().includes('screenshot') ||
          i.filename.toLowerCase().includes('screen_'))
    );
  }
  if (category === 'recent') {
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return allEntry.items.filter((i) => i.creationTime >= sevenDaysAgoMs);
  }
  return [];
}

export interface MediaPermissionState {
  granted: boolean;
  canAskAgain: boolean;
  accessPrivileges?: string;
}

export async function checkMediaPermissions(): Promise<MediaPermissionState> {
  if (Platform.OS === 'web') {
    return { granted: false, canAskAgain: false };
  }
  const res = await getPermissionsAsync(false, ['photo', 'video']);
  return {
    granted: res.granted,
    canAskAgain: res.canAskAgain,
    accessPrivileges: res.accessPrivileges,
  };
}

export async function askMediaPermissions(): Promise<MediaPermissionState> {
  if (Platform.OS === 'web') {
    return { granted: false, canAskAgain: false };
  }
  const res = await requestPermissionsAsync(false, ['photo', 'video']);
  return {
    granted: res.granted,
    canAskAgain: res.canAskAgain,
    accessPrivileges: res.accessPrivileges,
  };
}

function estimateAssetSize(width: number, height: number, mediaType: 'image' | 'video', duration: number): number {
  if (mediaType === 'video') {
    const secs = Math.max(duration || 5, 1);
    return Math.round(secs * 1.45 * 1024 * 1024);
  }
  const pixels = Math.max(width * height, 1080 * 1440);
  return Math.round(pixels * 0.32);
}

async function hydrateAssetsFast(
  assets: Asset[],
  albumName?: string
): Promise<SwipeMediaItem[]> {
  const results: SwipeMediaItem[] = [];
  // Hydrate in small chunks of 8 to avoid Android MediaStore CursorWindow exhaustion on huge libraries
  for (let i = 0; i < assets.length; i += HYDRATE_CHUNK_SIZE) {
    const chunk = assets.slice(i, i + HYDRATE_CHUNK_SIZE);
    const hydrated = await Promise.all(
      chunk.map(async (asset): Promise<SwipeMediaItem | null> => {
        try {
          const info = await asset.getInfo();
          const kind: 'image' | 'video' =
            info.mediaType === MediaType.VIDEO ? 'video' : 'image';
          const duration = info.duration ?? 0;
          const sizeBytes = estimateAssetSize(info.width, info.height, kind, duration);
          return {
            id: info.id,
            uri: info.uri,
            filename: info.filename || 'Media Item',
            mediaType: kind,
            width: info.width || 1080,
            height: info.height || 1920,
            duration,
            creationTime: info.creationTime ?? Date.now(),
            modificationTime: info.modificationTime ?? Date.now(),
            sizeBytes,
            ...(albumName ? { albumName } : {}),
            isSystemFavorite: Boolean(info.isFavorite),
          };
        } catch {
          return null;
        }
      })
    );
    for (const item of hydrated) {
      if (item !== null) results.push(item);
    }
  }
  return results;
}

async function getCachedAlbumHandle(title: string): Promise<Album | null> {
  const existing = albumHandleCache.get(title);
  if (existing) return existing;
  const album = await Album.get(title).catch(() => null);
  if (album) {
    albumHandleCache.set(title, album);
  }
  return album;
}

export async function fetchMediaByCategory(
  category: SwipeCategory,
  limit = 24,
  offset = 0
): Promise<SwipeMediaItem[]> {
  if (Platform.OS === 'web') {
    return [];
  }

  let query = new Query().orderBy({ key: AssetField.CREATION_TIME, ascending: false });

  if (category === 'photos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.IMAGE);
  } else if (category === 'videos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.VIDEO);
  } else if (category === 'large_videos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.VIDEO).gte(AssetField.DURATION, 15);
  } else if (category === 'screenshots') {
    const screenshotsAlbum = await getCachedAlbumHandle('Screenshots');
    if (screenshotsAlbum) {
      query = query.album(screenshotsAlbum);
    } else {
      query = query.eq(AssetField.MEDIA_TYPE, MediaType.IMAGE);
    }
  } else if (category === 'recent') {
    const sevenDaysAgoSec = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
    query = query
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .gte(AssetField.CREATION_TIME, sevenDaysAgoSec);
  } else {
    query = query.within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO]);
  }

  const assets = await query.limit(limit).offset(offset).exe();
  let items = await hydrateAssetsFast(assets);

  if (category === 'screenshots') {
    const looksLikeScreenshot = items.filter(
      (item) =>
        item.filename.toLowerCase().includes('screenshot') ||
        item.filename.toLowerCase().includes('screen_')
    );
    if (looksLikeScreenshot.length > 0) {
      items = looksLikeScreenshot;
    }
  }

  return items;
}

export async function fetchDeviceAlbums(forceRefresh = false): Promise<AlbumMetadata[]> {
  if (Platform.OS === 'web') return [];
  if (!forceRefresh && cachedAlbums) return cachedAlbums;
  try {
    const raw = await Album.getAlbumsMetadata();
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    const unique: AlbumMetadata[] = [];

    for (const alb of raw) {
      const title = (alb.title ?? '').trim();
      if (!title) continue;
      const normTitle = title.toLowerCase();
      const idKey = String(alb.id ?? normTitle);
      if (seenIds.has(idKey) || seenTitles.has(normTitle)) continue;
      seenIds.add(idKey);
      seenTitles.add(normTitle);
      unique.push({ ...alb, id: idKey, title });
    }

    cachedAlbums = unique;
    return unique;
  } catch {
    return [];
  }
}

export async function fetchMediaByAlbumTitle(
  albumTitle: string,
  limit = 24,
  offset = 0
): Promise<SwipeMediaItem[]> {
  if (Platform.OS === 'web') return [];
  const album = await getCachedAlbumHandle(albumTitle);
  if (!album) return [];

  const assets = await new Query()
    .album(album)
    .orderBy({ key: AssetField.CREATION_TIME, ascending: false })
    .limit(limit)
    .offset(offset)
    .exe();

  return hydrateAssetsFast(assets, albumTitle);
}

export async function toggleSystemFavorite(assetId: string, isFavorite: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const asset = new Asset(assetId);
    await asset.setFavorite(isFavorite);
  } catch {
    // Some Android OEM ROMs restrict MediaStore IS_FAVORITE mutations; SQLite still persists it
  }
}

export async function saveMediaToGalleryAlbum(
  assetId: string,
  albumName: string,
  fallbackUri?: string
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const existingAlbum = await Album.get(albumName);
    const asset = assetId.startsWith('demo-') && fallbackUri
      ? await Asset.create(fallbackUri)
      : new Asset(assetId);

    if (existingAlbum) {
      await existingAlbum.add(asset);
    } else {
      await Album.create(albumName, [asset], false);
    }
    return true;
  } catch {
    return false;
  }
}

export async function batchDeleteMediaAssets(assetIds: string[]): Promise<boolean> {
  if (Platform.OS === 'web' || assetIds.length === 0) return true;
  const realIds = assetIds.filter((id) => !id.startsWith('demo-'));
  if (realIds.length === 0) return true;
  const assets = realIds.map((id) => new Asset(id));
  await Asset.delete(assets);
  return true;
}

/**
 * Optional local preview items so users can immediately explore the swipe UX
 * before granting permissions or when previewing on an empty emulator.
 */
export const DEMO_SWIPE_ITEMS: SwipeMediaItem[] = [
  {
    id: 'demo-1',
    uri: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1080&q=80',
    filename: 'IMG_20261224_Sunset_Valley.jpg',
    mediaType: 'image',
    width: 1080,
    height: 1620,
    duration: 0,
    creationTime: Date.now() - 2 * 3600 * 1000,
    modificationTime: Date.now() - 2 * 3600 * 1000,
    sizeBytes: 4.8 * 1024 * 1024,
    albumName: 'Camera',
    isDemo: true,
  },
  {
    id: 'demo-2',
    uri: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1080&q=80',
    filename: 'Screenshot_20261223_Receipt.png',
    mediaType: 'image',
    width: 1080,
    height: 1920,
    duration: 0,
    creationTime: Date.now() - 26 * 3600 * 1000,
    modificationTime: Date.now() - 26 * 3600 * 1000,
    sizeBytes: 2.3 * 1024 * 1024,
    albumName: 'Screenshots',
    isDemo: true,
  },
  {
    id: 'demo-3',
    uri: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1080&q=80',
    filename: 'IMG_20261220_Morning_Mist.jpg',
    mediaType: 'image',
    width: 1080,
    height: 1620,
    duration: 0,
    creationTime: Date.now() - 4 * 24 * 3600 * 1000,
    modificationTime: Date.now() - 4 * 24 * 3600 * 1000,
    sizeBytes: 6.1 * 1024 * 1024,
    albumName: 'Camera',
    isDemo: true,
  },
  {
    id: 'demo-4',
    uri: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1080&q=80',
    filename: 'WA_20261218_Roadtrip_Clip.jpg',
    mediaType: 'image',
    width: 1080,
    height: 1620,
    duration: 0,
    creationTime: Date.now() - 8 * 24 * 3600 * 1000,
    modificationTime: Date.now() - 8 * 24 * 3600 * 1000,
    sizeBytes: 18.4 * 1024 * 1024,
    albumName: 'WhatsApp Images',
    isDemo: true,
  },
];
