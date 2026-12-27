import React, { useMemo } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { GlassCard } from '@/components/GlassCard';
import { computeCleanupStreak, SPACE_MILESTONES } from '@/services/milestoneService';
import { formatBytes } from '@/utils/format';
import type { CleanupRecord } from '@/types/media';

interface MilestonesCardProps {
  cleanupHistory: CleanupRecord[];
  totalReclaimedBytes: number;
}

export function MilestonesCard({
  cleanupHistory,
  totalReclaimedBytes,
}: MilestonesCardProps) {
  const theme = useTheme();
  const summary = useMemo(
    () => computeCleanupStreak(cleanupHistory, totalReclaimedBytes),
    [cleanupHistory, totalReclaimedBytes]
  );

  const handleShareMilestone = async () => {
    const freedText = formatBytes(Math.max(totalReclaimedBytes, 0));
    const badge = summary.currentMilestone?.label ?? 'Storage Cleaner';
    const streakPart =
      summary.streakDays > 1 ? ` on a ${summary.streakDays}-day cleanup streak` : '';
    try {
      await Share.share({
        message: `I just freed ${freedText} (${summary.totalFilesCleaned} files)${streakPart} and unlocked "${badge}" in SwipeVault — 100% offline Reels-style photo & file cleaner!`,
      });
    } catch {
      // user dismissed share sheet
    }
  };

  return (
    <GlassCard borderRadius={20} contentStyle={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.titleRow}>
          <View style={[styles.flameBox, { backgroundColor: theme.warningSoft }]}>
            <Ionicons
              name={summary.streakDays > 0 ? 'flame' : 'trophy-outline'}
              size={20}
              color={theme.warning}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.text }]}>
              {summary.streakDays > 0
                ? `${summary.streakDays}-Day Cleanup Streak`
                : 'Cleanup Milestones'}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {summary.weeklyBytesFreed > 0
                ? `${formatBytes(summary.weeklyBytesFreed)} freed this week • ${summary.unlockedCount}/${SPACE_MILESTONES.length} badges`
                : 'Swipe clean or run Smart Cleaner to unlock badges'}
            </Text>
          </View>
        </View>

        {totalReclaimedBytes > 0 && (
          <Pressable
            style={[
              styles.shareBtn,
              { backgroundColor: theme.primarySoft, borderColor: theme.primary },
            ]}
            onPress={handleShareMilestone}
          >
            <Ionicons name="share-social-outline" size={14} color={theme.primary} />
            <Text style={[styles.shareBtnText, { color: theme.primary }]}>Share</Text>
          </Pressable>
        )}
      </View>

      {/* Progress toward next Space-Saved Milestone */}
      {summary.nextMilestone ? (
        <View style={styles.progressSection}>
          <View style={styles.progressLabels}>
            <Text style={[styles.progressLeft, { color: theme.textSecondary }]}>
              Next Badge: <Text style={{ fontWeight: '800', color: theme.text }}>{summary.nextMilestone.label}</Text>
            </Text>
            <Text style={[styles.progressRight, { color: theme.primary }]}>
              {formatBytes(totalReclaimedBytes)} / {formatBytes(summary.nextMilestone.thresholdBytes, 0)}
            </Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
            <LinearGradient
              colors={['#6366F1', '#EC4899']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[
                styles.progressFill,
                { width: `${Math.max(summary.progressToNextPercent, totalReclaimedBytes > 0 ? 6 : 2)}%` },
              ]}
            />
          </View>
        </View>
      ) : (
        <Text style={[styles.maxRankText, { color: theme.success }]}>
          All {SPACE_MILESTONES.length} Milestones Unlocked — Phone Lifesaver!
        </Text>
      )}

      {/* Horizontal Badge Strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.badgeStrip}
      >
        {SPACE_MILESTONES.map((m) => {
          const unlocked = totalReclaimedBytes >= m.thresholdBytes;
          return (
            <View
              key={m.id}
              style={[
                styles.badgeChip,
                {
                  backgroundColor: unlocked ? `${m.accent}22` : theme.surfaceElevated,
                  borderColor: unlocked ? m.accent : theme.border,
                  opacity: unlocked ? 1 : 0.55,
                },
              ]}
            >
              <Ionicons
                name={unlocked ? m.icon : 'lock-closed-outline'}
                size={14}
                color={unlocked ? m.accent : theme.textMuted}
              />
              <View>
                <Text
                  style={[
                    styles.badgeTitle,
                    { color: unlocked ? theme.text : theme.textMuted },
                  ]}
                >
                  {m.label}
                </Text>
                <Text style={[styles.badgeReq, { color: theme.textMuted }]}>
                  {formatBytes(m.thresholdBytes, 0)}
                </Text>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 15,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  flameBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  shareBtnText: {
    fontSize: 11,
    fontWeight: '800',
  },
  progressSection: {
    gap: 6,
  },
  progressLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressLeft: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressRight: {
    fontSize: 11,
    fontWeight: '800',
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  maxRankText: {
    fontSize: 12,
    fontWeight: '800',
  },
  badgeStrip: {
    gap: 8,
  },
  badgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: 1,
  },
  badgeTitle: {
    fontSize: 11,
    fontWeight: '800',
  },
  badgeReq: {
    fontSize: 10,
    fontWeight: '600',
  },
});
