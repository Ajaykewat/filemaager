import {
  findBlurryPhotos,
  findOldScreenshots,
  groupDuplicatePhotos,
  hexHammingDistance,
  type AnalyzedPhoto,
} from '@/services/smartPhotoService';
import type { SwipeMediaItem } from '@/types/media';

function makePhoto(overrides: Partial<SwipeMediaItem> = {}): SwipeMediaItem {
  return {
    id: overrides.id ?? 'p1',
    uri: overrides.uri ?? 'file:///photo.jpg',
    filename: overrides.filename ?? 'IMG_20261227_001.jpg',
    mediaType: 'image',
    width: overrides.width ?? 3000,
    height: overrides.height ?? 4000,
    duration: 0,
    creationTime: overrides.creationTime ?? Date.now(),
    modificationTime: overrides.modificationTime ?? Date.now(),
    sizeBytes: overrides.sizeBytes ?? 3 * 1024 * 1024,
    albumName: overrides.albumName,
    isSystemFavorite: overrides.isSystemFavorite,
  };
}

describe('smartPhotoService', () => {
  test('hexHammingDistance computes exact bit-level difference on 64-bit hashes', () => {
    expect(hexHammingDistance('ffffffffffffffff', 'ffffffffffffffff')).toBe(0);
    expect(hexHammingDistance('0000000000000000', '0000000000000001')).toBe(1);
    expect(hexHammingDistance('0000000000000000', '000000000000000f')).toBe(4);
    expect(hexHammingDistance('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(hexHammingDistance('', '0000000000000000')).toBe(64);
  });

  test('groupDuplicatePhotos clusters near-identical hashes and selects sharpest photo as Best Shot', () => {
    const photos: AnalyzedPhoto[] = [
      {
        item: makePhoto({ id: 'blurry-dup', sizeBytes: 4_000_000 }),
        dHash: 'a1b2c3d4e5f60708',
        blurScore: 45,
      },
      {
        item: makePhoto({ id: 'sharp-best', sizeBytes: 5_000_000 }),
        // 2 bits different from anchor (0x08 vs 0x0b = 2 bits)
        dHash: 'a1b2c3d4e5f6070b',
        blurScore: 320,
      },
      {
        item: makePhoto({ id: 'unique-photo', sizeBytes: 2_000_000 }),
        dHash: '00000000ffffffff',
        blurScore: 250,
      },
    ];

    const groups = groupDuplicatePhotos(photos, 6);
    expect(groups).toHaveLength(1);
    expect(groups[0].bestShot.item.id).toBe('sharp-best');
    expect(groups[0].duplicates.map((d) => d.item.id)).toEqual(['blurry-dup']);
    expect(groups[0].reclaimableBytes).toBe(4_000_000);
    expect(groups[0].reason).toBe('visual_match');
  });

  test('findBlurryPhotos filters below threshold, excludes screenshots, and sorts blurriest first', () => {
    const photos: AnalyzedPhoto[] = [
      { item: makePhoto({ id: 'sharp', filename: 'IMG_1.jpg' }), dHash: '', blurScore: 210 },
      { item: makePhoto({ id: 'blur2', filename: 'IMG_2.jpg' }), dHash: '', blurScore: 42 },
      { item: makePhoto({ id: 'blur1', filename: 'IMG_3.jpg' }), dHash: '', blurScore: 15 },
      {
        item: makePhoto({ id: 'shot', filename: 'Screenshot_20261227.png' }),
        dHash: '',
        blurScore: 12,
      },
    ];

    const blurry = findBlurryPhotos(photos, 68);
    expect(blurry.map((b) => b.item.id)).toEqual(['blur1', 'blur2']);
  });

  test('findOldScreenshots returns only screenshots older than 30 days', () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const items: SwipeMediaItem[] = [
      makePhoto({ id: 'old-shot', filename: 'Screenshot_old.png', creationTime: now - 45 * dayMs }),
      makePhoto({ id: 'new-shot', filename: 'Screenshot_new.png', creationTime: now - 5 * dayMs }),
      makePhoto({ id: 'old-cam', filename: 'IMG_old.jpg', creationTime: now - 60 * dayMs }),
    ];

    const oldShots = findOldScreenshots(items, 30, now);
    expect(oldShots.map((s) => s.id)).toEqual(['old-shot']);
  });
});
