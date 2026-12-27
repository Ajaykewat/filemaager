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
import type { MonthBucket, SwipeCategory, SwipeMediaItem } from '@/types/media';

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
  if (category === 'old_screenshots') {
    const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return allEntry.items.filter((i) => {
      const ts = i.creationTime > 1e12 ? i.creationTime : i.creationTime * 1000;
      return (
        i.mediaType === 'image' &&
        ts < thirtyDaysAgoMs &&
        (i.filename.toLowerCase().includes('screenshot') ||
          i.filename.toLowerCase().includes('screen_'))
      );
    });
  }
  if (category === 'whatsapp') {
    return allEntry.items.filter((i) => {
      const lower = i.filename.toLowerCase();
      const alb = (i.albumName ?? '').toLowerCase();
      return (
        alb.includes('whatsapp') ||
        alb.includes('telegram') ||
        lower.includes('-wa') ||
        lower.startsWith('wa_')
      );
    });
  }
  if (category === 'recent') {
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return allEntry.items.filter((i) => {
      const ts = i.creationTime > 1e12 ? i.creationTime : i.creationTime * 1000;
      return ts >= sevenDaysAgoMs;
    });
  }
  return [];
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Generates the last N calendar months as millisecond ranges for Month-by-Month Memory Cleaning.
 */
export function buildRecentMonthBuckets(monthsBack = 24, nowMs = Date.now()): MonthBucket[] {
  const now = new Date(nowMs);
  const buckets: MonthBucket[] = [];
  for (let i = 0; i < monthsBack; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1, 0, 0, 0, 0);
    const year = d.getFullYear();
    const month = d.getMonth();
    const startMs = d.getTime();
    const endDate = new Date(year, month + 1, 0, 23, 59, 59, 999);
    const endMs = endDate.getTime();
    buckets.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: `${SHORT_MONTHS[month]} ${year}`,
      shortLabel: `${SHORT_MONTHS[month]} '${String(year).slice(-2)}`,
      year,
      month,
      startMs,
      endMs,
    });
  }
  return buckets;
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

  if (category === 'whatsapp') {
    const candidateTitles = [
      'WhatsApp Images',
      'WhatsApp Video',
      'WhatsApp Animated Gifs',
      'Telegram Images',
      'Telegram Video',
    ];
    const matchedAlbums: Album[] = [];
    for (const title of candidateTitles) {
      const alb = await getCachedAlbumHandle(title);
      if (alb) matchedAlbums.push(alb);
    }

    if (matchedAlbums.length > 0) {
      const perAlbum = Math.max(Math.ceil(limit / matchedAlbums.length), 8);
      const albumOffset = Math.floor(offset / matchedAlbums.length);
      const gathered: SwipeMediaItem[] = [];
      for (const alb of matchedAlbums) {
        const assets = await new Query()
          .album(alb)
          .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
          .limit(perAlbum)
          .offset(albumOffset)
          .exe()
          .catch(() => []);
        const hydrated = await hydrateAssetsFast(assets, 'WhatsApp');
        gathered.push(...hydrated);
      }
      const dedup = new Map<string, SwipeMediaItem>();
      for (const it of gathered) dedup.set(it.id, it);
      return Array.from(dedup.values())
        .sort((a, b) => b.modificationTime - a.modificationTime)
        .slice(0, limit);
    }

    // Fallback: filter recent gallery for WhatsApp/Telegram naming patterns
    const assets = await new Query()
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
      .limit(limit * 3)
      .offset(offset)
      .exe();
    const hydrated = await hydrateAssetsFast(assets);
    return hydrated
      .filter((item) => {
        const lower = item.filename.toLowerCase();
        return lower.includes('-wa') || lower.startsWith('wa_') || lower.includes('whatsapp') || lower.includes('telegram');
      })
      .slice(0, limit);
  }

  if (category === 'on_this_day') {
    if (offset > 0) return [];
    const now = new Date();
    const targetDay = now.getDate();
    const targetMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Query exact "On This Day" windows for the past 5 years (same day +/- 1 day)
    const collected: SwipeMediaItem[] = [];
    for (let y = 1; y <= 5; y++) {
      const start = new Date(currentYear - y, targetMonth, targetDay - 1, 0, 0, 0, 0).getTime();
      const end = new Date(currentYear - y, targetMonth, targetDay + 1, 23, 59, 59, 999).getTime();
      const assets = await new Query()
        .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
        .gte(AssetField.MODIFICATION_TIME, start)
        .lte(AssetField.MODIFICATION_TIME, end)
        .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
        .limit(12)
        .exe()
        .catch(() => []);
      if (assets.length > 0) {
        collected.push(...(await hydrateAssetsFast(assets, `On This Day ${currentYear - y}`)));
      }
    }

    // If user's phone has <1 year of photos, show same calendar day from previous months
    if (collected.length < 6) {
      for (let m = 1; m <= 11; m++) {
        const start = new Date(currentYear, targetMonth - m, targetDay - 1, 0, 0, 0, 0).getTime();
        const end = new Date(currentYear, targetMonth - m, targetDay + 1, 23, 59, 59, 999).getTime();
        const assets = await new Query()
          .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
          .gte(AssetField.MODIFICATION_TIME, start)
          .lte(AssetField.MODIFICATION_TIME, end)
          .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
          .limit(6)
          .exe()
          .catch(() => []);
        if (assets.length > 0) {
          collected.push(...(await hydrateAssetsFast(assets, 'Throwback')));
        }
        if (collected.length >= limit) break;
      }
    }

    const dedup = new Map<string, SwipeMediaItem>();
    for (const it of collected) dedup.set(it.id, it);
    return Array.from(dedup.values()).slice(0, limit);
  }

  let query = new Query().orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false });

  if (category === 'photos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.IMAGE);
  } else if (category === 'videos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.VIDEO);
  } else if (category === 'large_videos') {
    query = query.eq(AssetField.MEDIA_TYPE, MediaType.VIDEO).gte(AssetField.DURATION, 15);
  } else if (category === 'screenshots' || category === 'old_screenshots') {
    const screenshotsAlbum = await getCachedAlbumHandle('Screenshots');
    if (screenshotsAlbum) {
      query = query.album(screenshotsAlbum);
    } else {
      query = query.eq(AssetField.MEDIA_TYPE, MediaType.IMAGE);
    }
    if (category === 'old_screenshots') {
      const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
      query = query.lt(AssetField.MODIFICATION_TIME, thirtyDaysAgoMs);
    }
  } else if (category === 'recent') {
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    query = query
      .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
      .gte(AssetField.MODIFICATION_TIME, sevenDaysAgoMs);
  } else {
    query = query.within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO]);
  }

  const assets = await query.limit(limit).offset(offset).exe();
  let items = await hydrateAssetsFast(assets);

  if (category === 'screenshots' || category === 'old_screenshots') {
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

export async function fetchMediaByMonth(
  bucket: MonthBucket,
  limit = 20,
  offset = 0
): Promise<SwipeMediaItem[]> {
  if (Platform.OS === 'web') return [];
  const assets = await new Query()
    .within(AssetField.MEDIA_TYPE, [MediaType.IMAGE, MediaType.VIDEO])
    .gte(AssetField.MODIFICATION_TIME, bucket.startMs)
    .lte(AssetField.MODIFICATION_TIME, bucket.endMs)
    .orderBy({ key: AssetField.MODIFICATION_TIME, ascending: false })
    .limit(limit)
    .offset(offset)
    .exe();

  return hydrateAssetsFast(assets, bucket.label);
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
