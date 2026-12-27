import { SwipeVaultNative } from 'swipevault-native';
import { fetchMediaByCategory } from '@/services/mediaService';
import type { SwipeMediaItem } from '@/types/media';

export interface AnalyzedPhoto {
  item: SwipeMediaItem;
  dHash: string;
  blurScore: number;
}

export interface DuplicateGroup {
  id: string;
  bestShot: AnalyzedPhoto;
  duplicates: AnalyzedPhoto[];
  allPhotos: AnalyzedPhoto[];
  reclaimableBytes: number;
  reason: 'visual_match' | 'burst_shot';
}

export interface SmartPhotoScanReport {
  scannedCount: number;
  duplicateGroups: DuplicateGroup[];
  blurryPhotos: AnalyzedPhoto[];
  oldScreenshots: SwipeMediaItem[];
  totalReclaimableBytes: number;
  nativeEngineUsed: boolean;
  scannedAt: number;
}

const NIBBLE_POPCOUNT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

/**
 * Computes exact bit-level Hamming distance between two 64-bit hex dHash strings.
 */
export function hexHammingDistance(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) {
    return 64;
  }
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const a = parseInt(hashA[i], 16);
    const b = parseInt(hashB[i], 16);
    if (Number.isNaN(a) || Number.isNaN(b)) return 64;
    dist += NIBBLE_POPCOUNT[(a ^ b) & 0xf];
  }
  return dist;
}

function isScreenshotFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.includes('screenshot') || lower.includes('screen_') || lower.startsWith('scr_');
}

function scoreBestShot(photo: AnalyzedPhoto): number {
  const sharpness = photo.blurScore >= 0 ? photo.blurScore : 100;
  const megapixels = ((photo.item.width || 1080) * (photo.item.height || 1440)) / 1_000_000;
  const favBonus = photo.item.isSystemFavorite ? 500 : 0;
  return sharpness * 2 + megapixels * 10 + favBonus;
}

/**
 * Groups visually identical or burst-similar photos using 64-bit perceptual dHash
 * (Hamming distance <= maxDistance) with an automatic burst-window fallback when
 * native pixel hashes are unavailable.
 */
export function groupDuplicatePhotos(
  photos: AnalyzedPhoto[],
  maxDistance = 6
): DuplicateGroup[] {
  const visited = new Set<number>();
  const groups: DuplicateGroup[] = [];

  for (let i = 0; i < photos.length; i++) {
    if (visited.has(i)) continue;
    const anchor = photos[i];
    const cluster: AnalyzedPhoto[] = [anchor];
    let reason: 'visual_match' | 'burst_shot' = 'visual_match';

    for (let j = i + 1; j < photos.length; j++) {
      if (visited.has(j)) continue;
      const candidate = photos[j];

      let matched = false;
      if (anchor.dHash && candidate.dHash) {
        const dist = hexHammingDistance(anchor.dHash, candidate.dHash);
        if (dist <= maxDistance) {
          matched = true;
          reason = 'visual_match';
        }
      } else {
        // Fallback when running on web preview without native bitmap decoder:
        // detect rapid burst shots taken within 3 seconds with identical aspect ratio
        const timeDeltaMs = Math.abs(anchor.item.creationTime - candidate.item.creationTime);
        const sameDims =
          anchor.item.width === candidate.item.width &&
          anchor.item.height === candidate.item.height;
        if (sameDims && timeDeltaMs <= 3000) {
          matched = true;
          reason = 'burst_shot';
        }
      }

      if (matched) {
        visited.add(j);
        cluster.push(candidate);
      }
    }

    if (cluster.length >= 2) {
      visited.add(i);
      const ranked = [...cluster].sort((a, b) => scoreBestShot(b) - scoreBestShot(a));
      const [bestShot, ...duplicates] = ranked;
      const reclaimableBytes = duplicates.reduce((sum, d) => sum + d.item.sizeBytes, 0);
      groups.push({
        id: `dup-${bestShot.item.id}`,
        bestShot,
        duplicates,
        allPhotos: ranked,
        reclaimableBytes,
        reason,
      });
    }
  }

  return groups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);
}

/**
 * Flags out-of-focus / blurry photos via Laplacian variance sharpness score.
 * Skips UI screenshots (which have flat backgrounds and can produce low variance).
 */
export function findBlurryPhotos(
  photos: AnalyzedPhoto[],
  blurThreshold = 68
): AnalyzedPhoto[] {
  return photos
    .filter(
      (p) =>
        p.blurScore >= 0 &&
        p.blurScore < blurThreshold &&
        !isScreenshotFilename(p.item.filename)
    )
    .sort((a, b) => a.blurScore - b.blurScore);
}

/**
 * Identifies screenshots older than `olderThanDays` days (default 30 days).
 */
export function findOldScreenshots(
  items: SwipeMediaItem[],
  olderThanDays = 30,
  nowMs = Date.now()
): SwipeMediaItem[] {
  const cutoffMs = nowMs - olderThanDays * 24 * 60 * 60 * 1000;
  return items
    .filter((it) => {
      if (it.mediaType !== 'image') return false;
      const tsMs = it.creationTime > 1e12 ? it.creationTime : it.creationTime * 1000;
      return tsMs < cutoffMs && (isScreenshotFilename(it.filename) || it.albumName?.toLowerCase() === 'screenshots');
    })
    .sort((a, b) => a.creationTime - b.creationTime);
}

export interface SmartPhotoScanOptions {
  maxPhotos?: number;
  blurThreshold?: number;
  duplicateDistance?: number;
  onProgress?: (scanned: number, total: number) => void;
  shouldCancel?: () => boolean;
}

const ANALYZE_CHUNK_SIZE = 24;

export async function runSmartPhotoAnalysis(
  options: SmartPhotoScanOptions = {}
): Promise<SmartPhotoScanReport> {
  const maxPhotos = options.maxPhotos ?? 240;
  const blurThreshold = options.blurThreshold ?? 68;
  const duplicateDistance = options.duplicateDistance ?? 6;

  // Fetch photos in memory-safe pages of 60 up to maxPhotos
  const photos: SwipeMediaItem[] = [];
  const pageSize = 60;
  for (let offset = 0; offset < maxPhotos; offset += pageSize) {
    if (options.shouldCancel?.()) break;
    const batch = await fetchMediaByCategory('photos', Math.min(pageSize, maxPhotos - offset), offset);
    if (batch.length === 0) break;
    photos.push(...batch);
    if (batch.length < pageSize) break;
  }

  // Also grab screenshots to catch old receipts/screenshots even beyond recent camera rolls
  const screenshots = await fetchMediaByCategory('screenshots', 120, 0).catch(() => []);
  const combinedForScreenshots = [...photos, ...screenshots];
  const dedupedById = new Map<string, SwipeMediaItem>();
  for (const item of combinedForScreenshots) {
    dedupedById.set(item.id, item);
  }
  const oldScreenshots = findOldScreenshots(Array.from(dedupedById.values()), 30);

  const total = photos.length;
  options.onProgress?.(0, total);

  const analyzed: AnalyzedPhoto[] = [];
  let nativeEngineUsed = false;

  for (let i = 0; i < total; i += ANALYZE_CHUNK_SIZE) {
    if (options.shouldCancel?.()) break;
    const chunk = photos.slice(i, i + ANALYZE_CHUNK_SIZE);
    const nativeResults = await SwipeVaultNative.analyzePhotos(
      chunk.map((c) => ({ id: c.id, uri: c.uri }))
    ).catch(() => []);

    const byId = new Map(nativeResults.map((r) => [r.id, r]));
    if (nativeResults.length > 0) {
      nativeEngineUsed = true;
    }

    for (const item of chunk) {
      const res = byId.get(item.id);
      analyzed.push({
        item,
        dHash: res?.ok ? res.dHash : '',
        blurScore: res?.ok ? res.blurScore : -1,
      });
    }

    options.onProgress?.(Math.min(i + chunk.length, total), total);
  }

  const duplicateGroups = groupDuplicatePhotos(analyzed, duplicateDistance);
  const blurryPhotos = findBlurryPhotos(analyzed, blurThreshold);

  // Compute deduplicated total reclaimable bytes across all 3 smart buckets
  const reclaimableMap = new Map<string, number>();
  for (const g of duplicateGroups) {
    for (const d of g.duplicates) {
      reclaimableMap.set(d.item.id, d.item.sizeBytes);
    }
  }
  for (const b of blurryPhotos) {
    reclaimableMap.set(b.item.id, b.item.sizeBytes);
  }
  for (const s of oldScreenshots) {
    reclaimableMap.set(s.id, s.sizeBytes);
  }

  let totalReclaimableBytes = 0;
  for (const bytes of reclaimableMap.values()) {
    totalReclaimableBytes += bytes;
  }

  return {
    scannedCount: analyzed.length,
    duplicateGroups,
    blurryPhotos,
    oldScreenshots,
    totalReclaimableBytes,
    nativeEngineUsed,
    scannedAt: Date.now(),
  };
}
