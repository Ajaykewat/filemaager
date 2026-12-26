import { buildWidgetStatusMessage } from '@/services/storageService';

describe('buildWidgetStatusMessage', () => {
  const baseStats = {
    totalBytes: 128 * 1024 ** 3,
    usedBytes: 64 * 1024 ** 3,
    freeBytes: 64 * 1024 ** 3,
    usedPercent: 50,
  };

  test('prioritizes Review Bin queued count over other messages', () => {
    const msg = buildWidgetStatusMessage(baseStats, 50 * 1024 * 1024, 5);
    expect(msg).toBe('5 files queued in Review Bin');
  });

  test('highlights reclaimable junk when above 10 MB', () => {
    const msg = buildWidgetStatusMessage(baseStats, 120 * 1024 * 1024, 0);
    expect(msg).toContain('junk & cache ready to clear');
  });

  test('warns when storage exceeds 85% usage', () => {
    const msg = buildWidgetStatusMessage({ ...baseStats, usedPercent: 89 }, 0, 0);
    expect(msg).toContain('89% full');
  });

  test('shows healthy remaining space message otherwise', () => {
    const msg = buildWidgetStatusMessage(baseStats, 0, 0);
    expect(msg).toContain('remaining');
  });
});
