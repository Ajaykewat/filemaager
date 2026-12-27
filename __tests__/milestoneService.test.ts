import {
  computeCleanupStreak,
  shouldTriggerStoreReview,
} from '@/services/milestoneService';
import type { CleanupRecord } from '@/types/media';

describe('milestoneService', () => {
  test('computeCleanupStreak tracks consecutive days, weekly bytes, and milestone progress', () => {
    const now = new Date('2026-12-27T12:00:00Z').getTime();
    const dayMs = 24 * 60 * 60 * 1000;

    const history: CleanupRecord[] = [
      { id: 1, filesDeleted: 12, bytesFreed: 60 * 1024 * 1024, category: 'Swipe', createdAt: now },
      { id: 2, filesDeleted: 8, bytesFreed: 50 * 1024 * 1024, category: 'Swipe', createdAt: now - dayMs },
      { id: 3, filesDeleted: 5, bytesFreed: 20 * 1024 * 1024, category: 'Junk', createdAt: now - 2 * dayMs },
      // Gap on day -3 breaks streak before day -4
      { id: 4, filesDeleted: 4, bytesFreed: 15 * 1024 * 1024, category: 'Junk', createdAt: now - 4 * dayMs },
    ];

    const totalReclaimed = 145 * 1024 * 1024;
    const summary = computeCleanupStreak(history, totalReclaimed, now);

    expect(summary.streakDays).toBe(3);
    expect(summary.cleanedToday).toBe(true);
    expect(summary.totalFilesCleaned).toBe(29);
    expect(summary.weeklyBytesFreed).toBe(145 * 1024 * 1024);
    expect(summary.currentMilestone?.id).toBe('space_100mb');
    expect(summary.nextMilestone?.id).toBe('space_500mb');
    expect(summary.unlockedCount).toBe(2);
  });

  test('shouldTriggerStoreReview enforces delight threshold and 30-day cooldown', () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    // Below 50 MB and < 10 files -> don't prompt
    expect(
      shouldTriggerStoreReview({
        totalReclaimedBytes: 12 * 1024 * 1024,
        sessionDeletedCount: 3,
        lastReviewPromptAt: 0,
        nowMs: now,
      })
    ).toBe(false);

    // Above 50 MB -> prompt
    expect(
      shouldTriggerStoreReview({
        totalReclaimedBytes: 75 * 1024 * 1024,
        sessionDeletedCount: 4,
        lastReviewPromptAt: 0,
        nowMs: now,
      })
    ).toBe(true);

    // Prompted 10 days ago -> cooldown blocks prompt
    expect(
      shouldTriggerStoreReview({
        totalReclaimedBytes: 300 * 1024 * 1024,
        sessionDeletedCount: 15,
        lastReviewPromptAt: now - 10 * dayMs,
        nowMs: now,
      })
    ).toBe(false);

    // Prompted 35 days ago -> allowed again
    expect(
      shouldTriggerStoreReview({
        totalReclaimedBytes: 300 * 1024 * 1024,
        sessionDeletedCount: 15,
        lastReviewPromptAt: now - 35 * dayMs,
        nowMs: now,
      })
    ).toBe(true);
  });
});
