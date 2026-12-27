import { Platform } from 'react-native';
import type { CleanupRecord } from '@/types/media';

export interface SpaceMilestone {
  id: string;
  label: string;
  thresholdBytes: number;
  icon: 'sparkles' | 'leaf' | 'flame' | 'trophy' | 'rocket' | 'diamond' | 'ribbon';
  accent: string;
}

export const SPACE_MILESTONES: SpaceMilestone[] = [
  {
    id: 'first_clean',
    label: 'First Spark',
    thresholdBytes: 10 * 1024 * 1024,
    icon: 'sparkles',
    accent: '#38BDF8',
  },
  {
    id: 'space_100mb',
    label: 'Pocket Tidier',
    thresholdBytes: 100 * 1024 * 1024,
    icon: 'leaf',
    accent: '#34D399',
  },
  {
    id: 'space_500mb',
    label: 'Half-Gig Hero',
    thresholdBytes: 500 * 1024 * 1024,
    icon: 'flame',
    accent: '#F59E0B',
  },
  {
    id: 'space_1gb',
    label: 'Gigabyte Saver',
    thresholdBytes: 1024 * 1024 * 1024,
    icon: 'trophy',
    accent: '#6366F1',
  },
  {
    id: 'space_5gb',
    label: 'Storage Master',
    thresholdBytes: 5 * 1024 * 1024 * 1024,
    icon: 'rocket',
    accent: '#EC4899',
  },
  {
    id: 'space_10gb',
    label: 'Vault Legend',
    thresholdBytes: 10 * 1024 * 1024 * 1024,
    icon: 'diamond',
    accent: '#A855F7',
  },
  {
    id: 'space_25gb',
    label: 'Phone Lifesaver',
    thresholdBytes: 25 * 1024 * 1024 * 1024,
    icon: 'ribbon',
    accent: '#10B981',
  },
];

export interface CleanupStreakSummary {
  streakDays: number;
  cleanedToday: boolean;
  weeklyBytesFreed: number;
  weeklyFilesCleaned: number;
  totalFilesCleaned: number;
  currentMilestone: SpaceMilestone | null;
  nextMilestone: SpaceMilestone | null;
  progressToNextPercent: number;
  unlockedCount: number;
}

function toLocalDayKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Pure, testable streak & milestone calculator over offline SQLite cleanup history.
 */
export function computeCleanupStreak(
  history: CleanupRecord[],
  totalReclaimedBytes: number,
  nowMs = Date.now()
): CleanupStreakSummary {
  const activeDays = new Set<string>();
  let weeklyBytesFreed = 0;
  let weeklyFilesCleaned = 0;
  let totalFilesCleaned = 0;
  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;

  for (const rec of history) {
    if (rec.filesDeleted > 0 || rec.bytesFreed > 0) {
      activeDays.add(toLocalDayKey(rec.createdAt));
    }
    totalFilesCleaned += rec.filesDeleted;
    if (rec.createdAt >= sevenDaysAgo) {
      weeklyBytesFreed += rec.bytesFreed;
      weeklyFilesCleaned += rec.filesDeleted;
    }
  }

  const todayKey = toLocalDayKey(nowMs);
  const cleanedToday = activeDays.has(todayKey);

  // Count consecutive days ending today (or yesterday if user hasn't cleaned yet today)
  let streakDays = 0;
  const cursor = new Date(nowMs);
  cursor.setHours(12, 0, 0, 0);
  if (!cleanedToday) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDays.has(toLocalDayKey(cursor.getTime()))) {
    streakDays++;
    cursor.setDate(cursor.getDate() - 1);
  }

  let currentMilestone: SpaceMilestone | null = null;
  let nextMilestone: SpaceMilestone | null = null;
  let unlockedCount = 0;

  for (const m of SPACE_MILESTONES) {
    if (totalReclaimedBytes >= m.thresholdBytes) {
      currentMilestone = m;
      unlockedCount++;
    } else if (!nextMilestone) {
      nextMilestone = m;
    }
  }

  let progressToNextPercent = 100;
  if (nextMilestone) {
    const floor = currentMilestone?.thresholdBytes ?? 0;
    const span = Math.max(nextMilestone.thresholdBytes - floor, 1);
    const ratio = (totalReclaimedBytes - floor) / span;
    progressToNextPercent = Math.min(Math.max(Math.round(ratio * 100), 0), 100);
  }

  return {
    streakDays,
    cleanedToday,
    weeklyBytesFreed,
    weeklyFilesCleaned,
    totalFilesCleaned,
    currentMilestone,
    nextMilestone,
    progressToNextPercent,
    unlockedCount,
  };
}

const REVIEW_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MIN_RECLAIMED_FOR_REVIEW_BYTES = 50 * 1024 * 1024; // 50 MB

export function shouldTriggerStoreReview(params: {
  totalReclaimedBytes: number;
  sessionDeletedCount: number;
  lastReviewPromptAt: number;
  nowMs?: number;
}): boolean {
  const now = params.nowMs ?? Date.now();
  if (params.sessionDeletedCount <= 0) return false;
  if (
    params.totalReclaimedBytes < MIN_RECLAIMED_FOR_REVIEW_BYTES &&
    params.sessionDeletedCount < 10
  ) {
    return false;
  }
  if (params.lastReviewPromptAt > 0 && now - params.lastReviewPromptAt < REVIEW_COOLDOWN_MS) {
    return false;
  }
  return true;
}

/**
 * Triggers native Google Play / App Store in-app review ONLY after a high-value
 * cleanup milestone (never on app boot). Returns true if the prompt was requested.
 */
export async function maybeRequestPlayStoreReview(params: {
  totalReclaimedBytes: number;
  sessionDeletedCount: number;
  lastReviewPromptAt: number;
}): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!shouldTriggerStoreReview(params)) return false;

  try {
    const StoreReview = await import('expo-store-review');
    const available = await StoreReview.isAvailableAsync();
    if (!available) return false;
    await StoreReview.requestReview();
    return true;
  } catch {
    return false;
  }
}
