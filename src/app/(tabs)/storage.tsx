import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SwipeVaultNative } from 'swipevault-native';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { MilestonesCard } from '@/components/MilestonesCard';
import { StorageMeterCard } from '@/components/StorageMeterCard';
import { formatBytes } from '@/utils/format';

export default function StorageDashboardScreen() {
  const theme = useTheme();
  const storageStats = useAppStore((s) => s.storageStats);
  const junkScan = useAppStore((s) => s.junkScan);
  const isScanningJunk = useAppStore((s) => s.isScanningJunk);
  const allFilesAccess = useAppStore((s) => s.allFilesAccess);
  const reviewBin = useAppStore((s) => s.reviewBin);
  const cleanupHistory = useAppStore((s) => s.cleanupHistory);
  const totalReclaimedBytes = useAppStore((s) => s.totalReclaimedBytes);

  const refreshStorage = useAppStore((s) => s.refreshStorage);
  const runJunkScan = useAppStore((s) => s.runJunkScan);
  const clearAppCacheNow = useAppStore((s) => s.clearAppCacheNow);
  const deleteJunkFilesNow = useAppStore((s) => s.deleteJunkFilesNow);
  const queueFileForDeletion = useAppStore((s) => s.queueFileForDeletion);
  const showToast = useAppStore((s) => s.showToast);
  const showDialog = useAppStore((s) => s.showDialog);

  const [refreshing, setRefreshing] = useState(false);

  const pendingBinBytes = useMemo(
    () => reviewBin.reduce((sum, item) => sum + item.sizeBytes, 0),
    [reviewBin]
  );

  useEffect(() => {
    refreshStorage().catch(() => {});
  }, [refreshStorage]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshStorage();
    if (allFilesAccess) {
      await runJunkScan();
    }
    setRefreshing(false);
  };

  const handleScanNow = async () => {
    if (Platform.OS === 'android' && SwipeVaultNative.isAvailable() && !allFilesAccess) {
      showDialog({
        title: 'Enable All-Files Access',
        message:
          'To scan temp files, residual APKs, empty folders, and large files across your storage, enable All-Files Access for SwipeVault.',
        icon: 'folder-open',
        tone: 'primary',
        buttons: [
          { text: 'Not Now', style: 'cancel' },
          {
            text: 'Open Settings',
            onPress: () => {
              SwipeVaultNative.requestAllFilesAccess().catch(() => {});
            },
          },
        ],
      });
      return;
    }
    const res = await runJunkScan();
    if (res) {
      showToast(`Scanned ${res.scannedFileCount.toLocaleString()} files offline`);
    } else {
      showToast('Full native scan available in Android dev/release builds');
    }
  };

  const handleClearAppCache = async () => {
    const freed = await clearAppCacheNow();
    showToast(
      freed > 0
        ? `Cleared ${formatBytes(freed)} of app cache`
        : 'App cache is already clean!'
    );
    if (allFilesAccess) {
      runJunkScan().catch(() => {});
    }
  };

  const handleCleanTempJunk = async () => {
    if (!junkScan || junkScan.tempJunkFiles.length === 0) {
      showToast('No temp junk files found');
      return;
    }
    const total = junkScan.tempJunkFiles.reduce((s, f) => s + f.size, 0);
    showDialog({
      title: 'Clean Temp & Log Files?',
      message: `Remove ${junkScan.tempJunkFiles.length} temporary/log files (${formatBytes(total)})?`,
      icon: 'sparkles',
      tone: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clean Now',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteJunkFilesNow(junkScan.tempJunkFiles, 'Temp Junk');
            showToast(`Removed ${res.deletedCount} junk files (${formatBytes(res.freedBytes)})`);
            await runJunkScan();
          },
        },
      ],
    });
  };

  const handleCleanEmptyFolders = async () => {
    if (!junkScan || junkScan.emptyFolders.length === 0) {
      showToast('No empty folders found');
      return;
    }
    showDialog({
      title: 'Remove Empty Folders?',
      message: `Delete ${junkScan.emptyFolders.length} empty folders from device storage?`,
      icon: 'folder-open-outline',
      tone: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove All',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteJunkFilesNow(junkScan.emptyFolders, 'Empty Folders');
            showToast(`Removed ${res.deletedCount} empty folders`);
            await runJunkScan();
          },
        },
      ],
    });
  };

  const handleOpenSystemStorage = async () => {
    const opened = await SwipeVaultNative.openAndroidStorageSettings();
    if (!opened) {
      showToast('Open Android Settings > Storage to clear other apps’ caches');
    }
  };

  const categoryRows = useMemo(() => {
    if (!junkScan) return [];
    const c = junkScan.categories;
    return [
      { label: 'Videos', icon: 'videocam' as const, color: '#EC4899', ...c.videos },
      { label: 'Images', icon: 'image' as const, color: '#6366F1', ...c.images },
      { label: 'Documents', icon: 'document-text' as const, color: '#0EA5E9', ...c.documents },
      { label: 'Audio', icon: 'musical-notes' as const, color: '#10B981', ...c.audio },
      { label: 'APK Installers', icon: 'cube' as const, color: '#F59E0B', ...c.apks },
      { label: 'Archives (ZIP/RAR)', icon: 'archive' as const, color: '#8B5CF6', ...c.archives },
      { label: 'Other Files', icon: 'ellipsis-horizontal-circle' as const, color: '#64748B', ...c.other },
    ].filter((r) => r.count > 0 || r.bytes > 0);
  }, [junkScan]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <GlassBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.screenTitle, { color: theme.text }]}>Storage & Cleanup</Text>
            <Text style={[styles.screenSub, { color: theme.textMuted }]}>
              100% offline storage analyzer & junk cleaner
            </Text>
          </View>
          <Pressable
            style={[styles.scanBtn, { backgroundColor: theme.primary }]}
            onPress={handleScanNow}
            disabled={isScanningJunk}
          >
            {isScanningJunk ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="scan" size={16} color="#FFFFFF" />
                <Text style={styles.scanBtnText}>Scan</Text>
              </>
            )}
          </Pressable>
        </View>

        <StorageMeterCard
          stats={storageStats}
          totalReclaimedBytes={totalReclaimedBytes}
          pendingBinBytes={pendingBinBytes}
          pendingBinCount={reviewBin.length}
        />

        {/* Smart On-Device Duplicate, Blurry & Old Screenshots Cleaner */}
        <Pressable onPress={() => router.push('/smart-cleaner' as Href)}>
          <GlassCard
            borderRadius={20}
            style={{ borderColor: theme.warning }}
            contentStyle={styles.smartBanner}
          >
            <View style={[styles.smartIcon, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="sparkles" size={22} color={theme.warning} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.smartTitle, { color: theme.text }]}>
                Smart Photo Cleaner
              </Text>
              <Text style={[styles.smartSub, { color: theme.textSecondary }]}>
                Find duplicate bursts, blurry photos &amp; 30d+ screenshots offline
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.warning} />
          </GlassCard>
        </Pressable>

        {/* Cleanup Streaks & Space-Saved Milestones */}
        <MilestonesCard
          cleanupHistory={cleanupHistory}
          totalReclaimedBytes={totalReclaimedBytes}
        />

        {/* Pending Review Bin Callout */}
        {reviewBin.length > 0 && (
          <Pressable
            style={[
              styles.binBanner,
              { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
            ]}
            onPress={() => router.push('/review-bin')}
          >
            <View style={styles.binBannerLeft}>
              <Ionicons name="trash-bin" size={22} color={theme.danger} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.binBannerTitle, { color: theme.text }]}>
                  {reviewBin.length} files queued ({formatBytes(pendingBinBytes)})
                </Text>
                <Text style={[styles.binBannerSub, { color: theme.textSecondary }]}>
                  Tap to review and delete in one batch
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.danger} />
          </Pressable>
        )}

        {/* Quick Cleanup Actions */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Cleanup</Text>
        <View style={styles.grid}>
          <Pressable
            style={[styles.actionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={handleClearAppCache}
          >
            <View style={[styles.actionIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="flash" size={20} color={theme.primary} />
            </View>
            <Text style={[styles.actionTitle, { color: theme.text }]}>Clear App Cache</Text>
            <Text style={[styles.actionMeta, { color: theme.textMuted }]}>
              {junkScan ? formatBytes(junkScan.appCacheBytes) : 'Instant clean'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.actionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={handleCleanTempJunk}
          >
            <View style={[styles.actionIcon, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="sparkles" size={20} color={theme.warning} />
            </View>
            <Text style={[styles.actionTitle, { color: theme.text }]}>Temp & Log Junk</Text>
            <Text style={[styles.actionMeta, { color: theme.textMuted }]}>
              {junkScan
                ? `${junkScan.tempJunkFiles.length} files (${formatBytes(
                    junkScan.tempJunkFiles.reduce((s, f) => s + f.size, 0)
                  )})`
                : 'Tap Scan above'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.actionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={handleCleanEmptyFolders}
          >
            <View style={[styles.actionIcon, { backgroundColor: theme.successSoft }]}>
              <Ionicons name="folder-open-outline" size={20} color={theme.success} />
            </View>
            <Text style={[styles.actionTitle, { color: theme.text }]}>Empty Folders</Text>
            <Text style={[styles.actionMeta, { color: theme.textMuted }]}>
              {junkScan ? `${junkScan.emptyFolders.length} empty` : 'Tap Scan above'}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.actionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={handleOpenSystemStorage}
          >
            <View style={[styles.actionIcon, { backgroundColor: theme.dangerSoft }]}>
              <Ionicons name="settings-outline" size={20} color={theme.danger} />
            </View>
            <Text style={[styles.actionTitle, { color: theme.text }]}>System App Caches</Text>
            <Text style={[styles.actionMeta, { color: theme.textMuted }]}>
              Android Storage Settings
            </Text>
          </Pressable>
        </View>

        {/* Play Store Compliance Info Tip */}
        <View
          style={[
            styles.infoCard,
            { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
          ]}
        >
          <Ionicons name="shield-checkmark-outline" size={18} color={theme.primary} />
          <Text style={[styles.infoText, { color: theme.textSecondary }]}>
            Android isolates other apps’ private caches for security. Use{' '}
            <Text style={{ fontWeight: '800', color: theme.text }}>System App Caches</Text> above
            for a 1-tap shortcut to Android’s native cache cleaner while SwipeVault cleans your
            media, temp junk, APKs, and empty folders directly.
          </Text>
        </View>

        {/* Category Breakdown */}
        {categoryRows.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Storage Breakdown ({junkScan?.scannedFileCount.toLocaleString()} files)
            </Text>
            <View
              style={[
                styles.listCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              {categoryRows.map((cat, idx) => (
                <View
                  key={cat.label}
                  style={[
                    styles.catRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  ]}
                >
                  <View style={[styles.catIcon, { backgroundColor: `${cat.color}22` }]}>
                    <Ionicons name={cat.icon} size={18} color={cat.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.catName, { color: theme.text }]}>{cat.label}</Text>
                    <Text style={[styles.catCount, { color: theme.textMuted }]}>
                      {cat.count.toLocaleString()} files
                    </Text>
                  </View>
                  <Text style={[styles.catSize, { color: theme.text }]}>
                    {formatBytes(cat.bytes)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Large Files Detector (>50 MB) */}
        {junkScan && junkScan.largeFiles.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Large Files (50 MB+)
            </Text>
            <View
              style={[
                styles.listCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              {junkScan.largeFiles.slice(0, 8).map((file, idx) => (
                <View
                  key={file.path}
                  style={[
                    styles.catRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  ]}
                >
                  <View style={[styles.catIcon, { backgroundColor: theme.dangerSoft }]}>
                    <Ionicons
                      name={file.category === 'video' ? 'videocam' : 'document'}
                      size={18}
                      color={theme.danger}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.catName, { color: theme.text }]} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={[styles.catCount, { color: theme.textMuted }]} numberOfLines={1}>
                      {formatBytes(file.size)} • {file.path}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.queueChip, { backgroundColor: theme.dangerSoft }]}
                    onPress={() => queueFileForDeletion(file)}
                  >
                    <Ionicons name="trash-outline" size={14} color={theme.danger} />
                    <Text style={[styles.queueChipText, { color: theme.danger }]}>Queue</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  screenTitle: {
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  screenSub: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  scanBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  binBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
  },
  binBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  binBannerTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  binBannerSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  smartBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  smartIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smartTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  smartSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  sectionBlock: {
    gap: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionCard: {
    width: '48.3%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  actionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  actionMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  listCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
  },
  catIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catName: {
    fontSize: 14,
    fontWeight: '700',
  },
  catCount: {
    fontSize: 12,
    marginTop: 1,
  },
  catSize: {
    fontSize: 14,
    fontWeight: '800',
  },
  queueChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  queueChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
});
