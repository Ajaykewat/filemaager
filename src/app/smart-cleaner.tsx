import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import {
  askMediaPermissions,
  checkMediaPermissions,
} from '@/services/mediaService';
import {
  runSmartPhotoAnalysis,
  type SmartPhotoScanReport,
} from '@/services/smartPhotoService';
import { measurePerformance } from '@/services/perfService';
import { formatBytes, formatRelativeDate } from '@/utils/format';
import type { SwipeMediaItem } from '@/types/media';

type SmartTab = 'duplicates' | 'blurry' | 'screenshots';

const GRID_GAP = 6;
const TILE_WIDTH = Math.floor((Dimensions.get('window').width - 32 - GRID_GAP * 2) / 3);

export default function SmartPhotoCleanerScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reviewBin = useAppStore((s) => s.reviewBin);
  const queueMediaForDeletion = useAppStore((s) => s.queueMediaForDeletion);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<SmartTab>('duplicates');
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState({ scanned: 0, total: 0 });
  const [report, setReport] = useState<SmartPhotoScanReport | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [queueing, setQueueing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const cancelledRef = useRef(false);
  const binIdSet = useMemo(() => new Set(reviewBin.map((r) => r.id)), [reviewBin]);

  const startScan = useCallback(async () => {
    cancelledRef.current = false;
    setScanning(true);
    setPermissionDenied(false);
    setProgress({ scanned: 0, total: 0 });

    try {
      let perm = await checkMediaPermissions();
      if (!perm.granted) {
        perm = await askMediaPermissions();
      }
      if (!perm.granted) {
        setPermissionDenied(true);
        setScanning(false);
        return;
      }

      const res = await measurePerformance('smart_photo_analysis', () =>
        runSmartPhotoAnalysis({
          maxPhotos: 240,
          onProgress: (scanned, total) => setProgress({ scanned, total }),
          shouldCancel: () => cancelledRef.current,
        })
      );
      if (cancelledRef.current) return;

      setReport(res);

      // Auto-preselect non-best duplicates so 1-tap clean works immediately
      const autoPick = new Set<string>();
      for (const g of res.duplicateGroups) {
        for (const dup of g.duplicates) {
          if (!binIdSet.has(dup.item.id)) {
            autoPick.add(dup.item.id);
          }
        }
      }
      setSelectedIds(autoPick);

      // Switch to whichever tab has results if Duplicates is empty
      if (res.duplicateGroups.length === 0) {
        if (res.blurryPhotos.length > 0) setTab('blurry');
        else if (res.oldScreenshots.length > 0) setTab('screenshots');
      }
    } finally {
      if (!cancelledRef.current) {
        setScanning(false);
      }
    }
  }, [binIdSet]);

  useEffect(() => {
    cancelledRef.current = false;
    Promise.resolve().then(() => {
      if (!cancelledRef.current) {
        startScan().catch(() => {});
      }
    });
    return () => {
      cancelledRef.current = true;
    };
  }, [startScan]);

  // Lookup map of all discovered items for fast selection math
  const itemLookup = useMemo(() => {
    const map = new Map<string, SwipeMediaItem>();
    if (!report) return map;
    for (const g of report.duplicateGroups) {
      for (const p of g.allPhotos) map.set(p.item.id, p.item);
    }
    for (const b of report.blurryPhotos) map.set(b.item.id, b.item);
    for (const s of report.oldScreenshots) map.set(s.id, s);
    return map;
  }, [report]);

  const activeSelectedItems = useMemo(() => {
    const list: SwipeMediaItem[] = [];
    for (const id of selectedIds) {
      if (binIdSet.has(id)) continue;
      const item = itemLookup.get(id);
      if (item) list.push(item);
    }
    return list;
  }, [selectedIds, binIdSet, itemLookup]);

  const selectedBytes = useMemo(
    () => activeSelectedItems.reduce((sum, item) => sum + item.sizeBytes, 0),
    [activeSelectedItems]
  );

  const toggleSelect = (id: string) => {
    if (binIdSet.has(id)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllInCurrentTab = () => {
    if (!report) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (tab === 'duplicates') {
        for (const g of report.duplicateGroups) {
          for (const d of g.duplicates) {
            if (!binIdSet.has(d.item.id)) next.add(d.item.id);
          }
        }
      } else if (tab === 'blurry') {
        for (const b of report.blurryPhotos) {
          if (!binIdSet.has(b.item.id)) next.add(b.item.id);
        }
      } else {
        for (const s of report.oldScreenshots) {
          if (!binIdSet.has(s.id)) next.add(s.id);
        }
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleQueueSelected = async () => {
    if (activeSelectedItems.length === 0 || queueing) return;
    setQueueing(true);
    try {
      for (const item of activeSelectedItems) {
        await queueMediaForDeletion(item);
      }
      showToast(
        `Queued ${activeSelectedItems.length} photo${activeSelectedItems.length === 1 ? '' : 's'} (${formatBytes(selectedBytes)}) to Review Bin`
      );
      setSelectedIds(new Set());
      router.push('/review-bin');
    } finally {
      setQueueing(false);
    }
  };

  const progressPct =
    progress.total > 0 ? Math.min(Math.round((progress.scanned / progress.total) * 100), 100) : 0;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.background,
          paddingTop: Math.max(insets.top, 10),
        },
      ]}
    >
      <GlassBackdrop />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={[
            styles.iconBtn,
            { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
          ]}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Smart Photo Cleaner</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            100% offline duplicate, blurry &amp; old screenshot finder
          </Text>
        </View>

        <Pressable
          style={[
            styles.iconBtn,
            { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
          ]}
          disabled={scanning}
          onPress={() => startScan()}
        >
          {scanning ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : (
            <Ionicons name="refresh" size={18} color={theme.primary} />
          )}
        </Pressable>
      </View>

      {permissionDenied ? (
        <View style={styles.centerState}>
          <GlassCard contentStyle={styles.stateCard}>
            <View style={[styles.stateIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="images-outline" size={34} color={theme.primary} />
            </View>
            <Text style={[styles.stateTitle, { color: theme.text }]}>Gallery Permission Needed</Text>
            <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
              Allow media access so SwipeVault can analyze duplicates and blurry shots locally on
              your phone — zero photos ever leave your device.
            </Text>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              onPress={() => startScan()}
            >
              <Text style={styles.primaryBtnText}>Allow &amp; Scan Now</Text>
            </Pressable>
          </GlassCard>
        </View>
      ) : scanning && !report ? (
        <View style={styles.centerState}>
          <GlassCard contentStyle={styles.stateCard}>
            <View style={[styles.stateIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="sparkles" size={34} color={theme.primary} />
            </View>
            <Text style={[styles.stateTitle, { color: theme.text }]}>
              Analyzing Your Photos Offline...
            </Text>
            <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
              {progress.total > 0
                ? `Scanning ${progress.scanned} of ${progress.total} photos (${progressPct}%) using perceptual dHash & sharpness scoring`
                : 'Loading recent gallery photos...'}
            </Text>
            <View style={[styles.progressTrack, { backgroundColor: theme.surfaceMuted }]}>
              <LinearGradient
                colors={['#6366F1', '#EC4899']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.progressFill, { width: `${Math.max(progressPct, 8)}%` }]}
              />
            </View>
          </GlassCard>
        </View>
      ) : report ? (
        <>
          {/* Summary Banner */}
          <View style={styles.summaryWrap}>
            <GlassCard borderRadius={18} contentStyle={styles.summaryCard}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>
                  RECLAIMABLE FROM {report.scannedCount} SCANNED PHOTOS
                </Text>
                <Text style={[styles.summaryValue, { color: theme.text }]}>
                  {formatBytes(report.totalReclaimableBytes)}
                </Text>
              </View>
              <View style={styles.summaryActions}>
                <Pressable
                  style={[
                    styles.miniChip,
                    { backgroundColor: theme.primarySoft, borderColor: theme.primary },
                  ]}
                  onPress={selectAllInCurrentTab}
                >
                  <Text style={[styles.miniChipText, { color: theme.primary }]}>Select Tab</Text>
                </Pressable>
                {selectedIds.size > 0 && (
                  <Pressable
                    style={[
                      styles.miniChip,
                      { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                    ]}
                    onPress={clearSelection}
                  >
                    <Text style={[styles.miniChipText, { color: theme.textSecondary }]}>Clear</Text>
                  </Pressable>
                )}
              </View>
            </GlassCard>
          </View>

          {/* Segmented Tabs */}
          <View
            style={[
              styles.segmentBar,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {(
              [
                {
                  id: 'duplicates',
                  label: `Duplicates (${report.duplicateGroups.length})`,
                  icon: 'copy-outline',
                },
                {
                  id: 'blurry',
                  label: `Blurry (${report.blurryPhotos.length})`,
                  icon: 'eye-off-outline',
                },
                {
                  id: 'screenshots',
                  label: `30d+ Shots (${report.oldScreenshots.length})`,
                  icon: 'phone-portrait-outline',
                },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[styles.segmentBtn, active && { backgroundColor: theme.primary }]}
                  onPress={() => setTab(t.id)}
                >
                  <Ionicons
                    name={t.icon}
                    size={13}
                    color={active ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                    numberOfLines={1}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Tab Body */}
          {tab === 'duplicates' ? (
            <ScrollView
              contentContainerStyle={[
                styles.scrollBody,
                { paddingBottom: activeSelectedItems.length > 0 ? 110 : 28 },
              ]}
            >
              {report.duplicateGroups.length === 0 ? (
                <GlassCard contentStyle={styles.emptyCard}>
                  <Ionicons name="checkmark-circle" size={38} color={theme.success} />
                  <Text style={[styles.stateTitle, { color: theme.text }]}>
                    No Duplicate Bursts Found!
                  </Text>
                  <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                    Your recent {report.scannedCount} photos look clean and unique. Check Blurry or
                    30d+ Screenshots tabs to reclaim more space.
                  </Text>
                </GlassCard>
              ) : (
                report.duplicateGroups.map((group) => (
                  <GlassCard
                    key={group.id}
                    borderRadius={18}
                    contentStyle={styles.dupGroupCard}
                  >
                    <View style={styles.dupHeader}>
                      <View>
                        <Text style={[styles.dupTitle, { color: theme.text }]}>
                          {group.allPhotos.length} Similar Photos
                        </Text>
                        <Text style={[styles.dupSub, { color: theme.textMuted }]}>
                          Keep Best Shot • Free {formatBytes(group.reclaimableBytes)}
                        </Text>
                      </View>
                      <View style={[styles.badgePill, { backgroundColor: theme.primarySoft }]}>
                        <Text style={[styles.badgePillText, { color: theme.primary }]}>
                          {group.reason === 'visual_match' ? 'Visual Match' : 'Burst'}
                        </Text>
                      </View>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.dupStrip}
                    >
                      {group.allPhotos.map((photo) => {
                        const isBest = photo.item.id === group.bestShot.item.id;
                        const isQueued = binIdSet.has(photo.item.id);
                        const isPicked = selectedIds.has(photo.item.id) && !isQueued;
                        return (
                          <Pressable
                            key={photo.item.id}
                            onPress={() => toggleSelect(photo.item.id)}
                            style={[
                              styles.dupThumbWrap,
                              {
                                borderColor: isPicked
                                  ? theme.danger
                                  : isBest
                                    ? theme.success
                                    : theme.border,
                                borderWidth: isPicked || isBest ? 2.5 : 1,
                              },
                            ]}
                          >
                            <Image
                              source={{ uri: photo.item.uri }}
                              recyclingKey={photo.item.id}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              allowDownscaling
                              decodeFormat="rgb"
                              cachePolicy="disk"
                            />
                            {isBest && (
                              <View style={[styles.bestBadge, { backgroundColor: theme.success }]}>
                                <Ionicons name="star" size={10} color="#FFFFFF" />
                                <Text style={styles.bestBadgeText}>Best</Text>
                              </View>
                            )}
                            {isQueued ? (
                              <View style={styles.queuedOverlay}>
                                <Text style={styles.queuedText}>In Bin</Text>
                              </View>
                            ) : (
                              <View
                                style={[
                                  styles.checkCircle,
                                  {
                                    backgroundColor: isPicked ? theme.danger : 'rgba(0,0,0,0.55)',
                                    borderColor: '#FFFFFF',
                                  },
                                ]}
                              >
                                {isPicked && <Ionicons name="trash" size={11} color="#FFFFFF" />}
                              </View>
                            )}
                            <View style={styles.sizeTag}>
                              <Text style={styles.sizeTagText}>
                                {formatBytes(photo.item.sizeBytes, 0)}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  </GlassCard>
                ))
              )}
            </ScrollView>
          ) : tab === 'blurry' ? (
            <FlatList
              data={report.blurryPhotos}
              keyExtractor={(p) => p.item.id}
              numColumns={3}
              windowSize={5}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              contentContainerStyle={[
                styles.gridContent,
                { paddingBottom: activeSelectedItems.length > 0 ? 110 : 28 },
              ]}
              columnWrapperStyle={styles.gridRow}
              ListEmptyComponent={
                <GlassCard contentStyle={styles.emptyCard}>
                  <Ionicons name="aperture-outline" size={38} color={theme.success} />
                  <Text style={[styles.stateTitle, { color: theme.text }]}>
                    All Photos Look Sharp!
                  </Text>
                  <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                    {report.nativeEngineUsed
                      ? 'Laplacian focus analysis found zero severely blurry photos in your recent gallery.'
                      : 'Install the Android build to enable native pixel sharpness analysis.'}
                  </Text>
                </GlassCard>
              }
              renderItem={({ item: photo }) => {
                const isQueued = binIdSet.has(photo.item.id);
                const isPicked = selectedIds.has(photo.item.id) && !isQueued;
                return (
                  <Pressable
                    style={[
                      styles.gridTile,
                      {
                        borderColor: isPicked ? theme.danger : theme.border,
                        borderWidth: isPicked ? 2.5 : 1,
                      },
                    ]}
                    onPress={() => toggleSelect(photo.item.id)}
                  >
                    <Image
                      source={{ uri: photo.item.uri }}
                      recyclingKey={photo.item.id}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      allowDownscaling
                      decodeFormat="rgb"
                      cachePolicy="disk"
                    />
                    <View style={styles.blurChip}>
                      <Text style={styles.blurChipText}>
                        Focus {Math.round(photo.blurScore)}
                      </Text>
                    </View>
                    {isQueued ? (
                      <View style={styles.queuedOverlay}>
                        <Text style={styles.queuedText}>In Bin</Text>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: isPicked ? theme.danger : 'rgba(0,0,0,0.55)',
                            borderColor: '#FFFFFF',
                          },
                        ]}
                      >
                        {isPicked && <Ionicons name="trash" size={11} color="#FFFFFF" />}
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />
          ) : (
            <FlatList
              data={report.oldScreenshots}
              keyExtractor={(s) => s.id}
              numColumns={3}
              windowSize={5}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              contentContainerStyle={[
                styles.gridContent,
                { paddingBottom: activeSelectedItems.length > 0 ? 110 : 28 },
              ]}
              columnWrapperStyle={styles.gridRow}
              ListEmptyComponent={
                <GlassCard contentStyle={styles.emptyCard}>
                  <Ionicons name="checkmark-done-circle" size={38} color={theme.success} />
                  <Text style={[styles.stateTitle, { color: theme.text }]}>
                    No Old Screenshots (30d+)
                  </Text>
                  <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                    You don’t have clutter from screenshots older than 30 days.
                  </Text>
                </GlassCard>
              }
              renderItem={({ item }) => {
                const isQueued = binIdSet.has(item.id);
                const isPicked = selectedIds.has(item.id) && !isQueued;
                return (
                  <Pressable
                    style={[
                      styles.gridTile,
                      {
                        borderColor: isPicked ? theme.danger : theme.border,
                        borderWidth: isPicked ? 2.5 : 1,
                      },
                    ]}
                    onPress={() => toggleSelect(item.id)}
                  >
                    <Image
                      source={{ uri: item.uri }}
                      recyclingKey={item.id}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      allowDownscaling
                      decodeFormat="rgb"
                      cachePolicy="disk"
                    />
                    <View style={styles.sizeTag}>
                      <Text style={styles.sizeTagText}>
                        {formatRelativeDate(item.creationTime)}
                      </Text>
                    </View>
                    {isQueued ? (
                      <View style={styles.queuedOverlay}>
                        <Text style={styles.queuedText}>In Bin</Text>
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: isPicked ? theme.danger : 'rgba(0,0,0,0.55)',
                            borderColor: '#FFFFFF',
                          },
                        ]}
                      >
                        {isPicked && <Ionicons name="trash" size={11} color="#FFFFFF" />}
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />
          )}

          {/* Sticky Bottom Action Bar */}
          {activeSelectedItems.length > 0 && (
            <View
              style={[
                styles.bottomBar,
                {
                  backgroundColor: theme.surface,
                  borderTopColor: theme.border,
                  paddingBottom: Math.max(insets.bottom, 16),
                },
              ]}
            >
              <Pressable
                style={[
                  styles.queueCta,
                  { backgroundColor: theme.danger, opacity: queueing ? 0.7 : 1 },
                ]}
                disabled={queueing}
                onPress={handleQueueSelected}
              >
                {queueing ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="trash-bin" size={18} color="#FFFFFF" />
                    <Text style={styles.queueCtaText}>
                      Move {activeSelectedItems.length} to Review Bin • Free{' '}
                      {formatBytes(selectedBytes)}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          )}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  stateCard: {
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  stateIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  stateSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  primaryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  summaryWrap: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  summaryActions: {
    flexDirection: 'row',
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  miniChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  segmentBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  segmentText: {
    fontSize: 11,
    fontWeight: '800',
  },
  scrollBody: {
    paddingHorizontal: 16,
    gap: 12,
  },
  emptyCard: {
    padding: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  dupGroupCard: {
    padding: 12,
    gap: 10,
  },
  dupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dupTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  dupSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  badgePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgePillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  dupStrip: {
    gap: 8,
  },
  dupThumbWrap: {
    width: 116,
    height: 144,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  bestBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  bestBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  checkCircle: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queuedOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  queuedText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  sizeTag: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sizeTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  gridContent: {
    paddingHorizontal: 16,
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
  gridTile: {
    width: TILE_WIDTH,
    height: TILE_WIDTH * 1.15,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  blurChip: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.86)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  blurChipText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  queueCta: {
    height: 52,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  queueCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
