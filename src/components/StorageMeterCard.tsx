import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { StorageStats } from 'swipevault-native';
import { useTheme } from '@/theme/colors';
import { formatBytes } from '@/utils/format';

interface StorageMeterCardProps {
  stats: StorageStats | null;
  totalReclaimedBytes: number;
  pendingBinBytes: number;
  pendingBinCount: number;
}

export function StorageMeterCard({
  stats,
  totalReclaimedBytes,
  pendingBinBytes,
  pendingBinCount,
}: StorageMeterCardProps) {
  const theme = useTheme();
  const usedPercent = Math.min(Math.max(stats?.usedPercent ?? 0, 0), 100);
  const isCritical = usedPercent >= 85;
  const isWarning = usedPercent >= 70 && usedPercent < 85;

  const badgeText = isCritical
    ? 'LOW STORAGE'
    : isWarning
      ? 'CLEANUP RECOMMENDED'
      : 'STORAGE HEALTHY';

  const badgeColor = isCritical
    ? theme.danger
    : isWarning
      ? theme.warning
      : theme.success;

  const badgeBg = isCritical
    ? theme.dangerSoft
    : isWarning
      ? theme.warningSoft
      : theme.successSoft;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.topRow}>
        <View>
          <Text style={[styles.caption, { color: theme.textMuted }]}>
            REMAINING STORAGE
          </Text>
          <Text style={[styles.freeValue, { color: theme.text }]}>
            {stats ? formatBytes(stats.freeBytes) : '--'}
            <Text style={[styles.freeSuffix, { color: theme.textMuted }]}> free</Text>
          </Text>
        </View>
        <View style={[styles.badge, { backgroundColor: badgeBg }]}>
          <Text style={[styles.badgeText, { color: badgeColor }]}>{badgeText}</Text>
        </View>
      </View>

      <View style={[styles.barTrack, { backgroundColor: theme.surfaceMuted }]}>
        <LinearGradient
          colors={
            isCritical
              ? ['#F43F5E', '#FB7185']
              : isWarning
                ? ['#F59E0B', '#F97316']
                : ['#6366F1', '#8B5CF6', '#EC4899']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.barFill, { width: `${usedPercent}%` }]}
        />
      </View>

      <View style={styles.usageRow}>
        <Text style={[styles.usageText, { color: theme.textSecondary }]}>
          {stats
            ? `${formatBytes(stats.usedBytes)} used of ${formatBytes(stats.totalBytes)}`
            : 'Reading device storage...'}
        </Text>
        <Text style={[styles.usagePercent, { color: theme.text }]}>
          {Math.round(usedPercent)}%
        </Text>
      </View>

      <View style={[styles.statsFooter, { borderTopColor: theme.border }]}>
        <View style={styles.footerMetric}>
          <Ionicons name="sparkles" size={16} color={theme.success} />
          <View>
            <Text style={[styles.metricValue, { color: theme.text }]}>
              {formatBytes(totalReclaimedBytes)}
            </Text>
            <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
              Total Reclaimed
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <View style={styles.footerMetric}>
          <Ionicons name="trash-bin" size={16} color={theme.danger} />
          <View>
            <Text style={[styles.metricValue, { color: theme.text }]}>
              {pendingBinCount > 0 ? formatBytes(pendingBinBytes) : '0 MB'}
            </Text>
            <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
              {pendingBinCount} Queued to Delete
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  caption: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  freeValue: {
    fontSize: 30,
    fontWeight: '900',
    marginTop: 2,
  },
  freeSuffix: {
    fontSize: 16,
    fontWeight: '600',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  barTrack: {
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  usageRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  usageText: {
    fontSize: 13,
    fontWeight: '600',
  },
  usagePercent: {
    fontSize: 14,
    fontWeight: '800',
  },
  statsFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
    gap: 14,
  },
  footerMetric: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  divider: {
    width: 1,
    height: 30,
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
});
