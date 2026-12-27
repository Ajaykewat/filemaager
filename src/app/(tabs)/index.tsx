import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FlatList as GestureFlatList } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import type { AlbumMetadata } from 'expo-media-library';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { SwipeMediaCard } from '@/components/SwipeMediaCard';
import { MediaRibbon } from '@/components/MediaRibbon';
import { UpdateBanner } from '@/components/UpdateBanner';
import {
  askMediaPermissions,
  checkMediaPermissions,
  DEMO_SWIPE_ITEMS,
  fetchDeviceAlbums,
  fetchMediaByAlbumTitle,
  fetchMediaByCategory,
  getCachedMediaFeed,
  getQuickSeedFromAllCache,
  invalidateMediaCache,
  setCachedMediaFeed,
} from '@/services/mediaService';
import { measurePerformance } from '@/services/perfService';
import { moveMediaToPrivateVault } from '@/services/vaultService';
import { formatBytes } from '@/utils/format';
import type { SwipeCategory, SwipeMediaItem } from '@/types/media';

const CATEGORIES: { id: SwipeCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'all', label: 'All Media', icon: 'images-outline' },
  { id: 'photos', label: 'Photos', icon: 'camera-outline' },
  { id: 'videos', label: 'Videos', icon: 'videocam-outline' },
  { id: 'screenshots', label: 'Screenshots', icon: 'phone-portrait-outline' },
  { id: 'large_videos', label: 'Large Videos', icon: 'film-outline' },
  { id: 'recent', label: 'Last 7 Days', icon: 'time-outline' },
];

const RIBBON_RESERVED_HEIGHT = 98;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 60 };

export default function SwipeFeedScreen() {
  const theme = useTheme();
  const storageStats = useAppStore((s) => s.storageStats);
  const flags = useAppStore((s) => s.flags);
  const reviewBin = useAppStore((s) => s.reviewBin);
  const swipeUndoStack = useAppStore((s) => s.swipeUndoStack);
  const adminUnlocked = useAppStore((s) => s.adminUnlocked);
  const settings = useAppStore((s) => s.settings);

  const queueMediaForDeletion = useAppStore((s) => s.queueMediaForDeletion);
  const markMediaKept = useAppStore((s) => s.markMediaKept);
  const undoLastSwipe = useAppStore((s) => s.undoLastSwipe);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const saveToGallery = useAppStore((s) => s.saveToGallery);
  const showToast = useAppStore((s) => s.showToast);

  const reelsListRef = useRef<GestureFlatList<SwipeMediaItem>>(null);
  const requestIdRef = useRef(0);
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(true);
  const nextOffsetRef = useRef(0);

  const [category, setCategory] = useState<SwipeCategory>('all');
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [deviceAlbums, setDeviceAlbums] = useState<AlbumMetadata[]>([]);
  const [showRibbon, setShowRibbon] = useState(true);
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [useDemoDeck, setUseDemoDeck] = useState(false);
  const [loading, setLoading] = useState(true);
  const [allItems, setAllItems] = useState<SwipeMediaItem[]>([]);
  const [sessionHandledIds, setSessionHandledIds] = useState<Set<string>>(new Set());
  const [activeIndex, setActiveIndex] = useState(0);
  const [stageHeight, setStageHeight] = useState(540);

  const INITIAL_PAGE_SIZE = 24;
  const NEXT_PAGE_SIZE = 36;

  const binIdSet = useMemo(() => new Set(reviewBin.map((i) => i.id)), [reviewBin]);
  const binBytes = useMemo(
    () => reviewBin.reduce((sum, item) => sum + item.sizeBytes, 0),
    [reviewBin]
  );

  const feedKey = selectedAlbum ? `alb:${selectedAlbum}` : `cat:${category}`;

  // Fetch permission + device album list once on mount (not on every tab switch)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const perm = await checkMediaPermissions();
      if (!mounted) return;
      setHasPermission(perm.granted);
      if (perm.granted) {
        const albums = await fetchDeviceAlbums();
        if (mounted) setDeviceAlbums(albums);
      } else {
        setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const loadFeed = useCallback(
    async (
      selectedCategory: SwipeCategory,
      albumTitle: string | null,
      demoOverride = false,
      forceRefresh = false
    ) => {
      const myReqId = ++requestIdRef.current;
      const key = albumTitle ? `alb:${albumTitle}` : `cat:${selectedCategory}`;

      if (demoOverride) {
        setAllItems(DEMO_SWIPE_ITEMS);
        hasMoreRef.current = false;
        nextOffsetRef.current = DEMO_SWIPE_ITEMS.length;
        setActiveIndex(0);
        setLoading(false);
        return;
      }

      if (forceRefresh) {
        invalidateMediaCache(key);
      }

      // 1. Instant 0ms render from in-memory feed cache when switching tabs back & forth
      const cached = !forceRefresh ? getCachedMediaFeed(key) : null;
      if (cached && cached.items.length > 0) {
        setAllItems(cached.items);
        hasMoreRef.current = cached.hasMore;
        nextOffsetRef.current = cached.nextOffset;
        setActiveIndex(0);
        setLoading(false);
        reelsListRef.current?.scrollToOffset({ offset: 0, animated: false });
        return;
      }

      // 2. Instant frame-0 pre-filter seed from `All Media` cache while hydrating full category
      const seed = !albumTitle && !forceRefresh ? getQuickSeedFromAllCache(selectedCategory) : [];
      if (seed.length > 0) {
        setAllItems(seed);
        setActiveIndex(0);
        setLoading(false);
        reelsListRef.current?.scrollToOffset({ offset: 0, animated: false });
      } else {
        setLoading(true);
      }

      try {
        const perm = hasPermission === true ? { granted: true } : await checkMediaPermissions();
        if (myReqId !== requestIdRef.current) return;
        setHasPermission(perm.granted);
        if (!perm.granted) {
          setAllItems([]);
          setLoading(false);
          return;
        }

        const fetched = await measurePerformance(
          'media_feed_load',
          () =>
            albumTitle
              ? fetchMediaByAlbumTitle(albumTitle, INITIAL_PAGE_SIZE, 0)
              : fetchMediaByCategory(selectedCategory, INITIAL_PAGE_SIZE, 0),
          { scope: albumTitle ? 'album' : selectedCategory }
        );
        if (myReqId !== requestIdRef.current) return;

        const hasMore = fetched.length >= INITIAL_PAGE_SIZE;
        hasMoreRef.current = hasMore;
        nextOffsetRef.current = fetched.length;
        setCachedMediaFeed(key, fetched, hasMore, fetched.length);
        setAllItems(fetched);
        setActiveIndex(0);
        reelsListRef.current?.scrollToOffset({ offset: 0, animated: false });

        // Prefetch first 4 images immediately for buttery scrolling
        const firstImageUris = fetched
          .slice(0, 4)
          .filter((i) => i.mediaType === 'image')
          .map((i) => i.uri);
        if (firstImageUris.length > 0) {
          Image.prefetch(firstImageUris).catch(() => {});
        }
      } catch {
        if (myReqId === requestIdRef.current && seed.length === 0) {
          setAllItems([]);
        }
      } finally {
        if (myReqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [hasPermission]
  );

  // Infinite pagination for large mobile libraries (thousands of photos & videos)
  const loadMoreFeed = useCallback(async () => {
    if (useDemoDeck || !hasPermission || loadingMoreRef.current || !hasMoreRef.current) {
      return;
    }
    loadingMoreRef.current = true;
    const myReqId = requestIdRef.current;
    const offset = nextOffsetRef.current;

    try {
      const more = selectedAlbum
        ? await fetchMediaByAlbumTitle(selectedAlbum, NEXT_PAGE_SIZE, offset)
        : await fetchMediaByCategory(category, NEXT_PAGE_SIZE, offset);

      if (myReqId !== requestIdRef.current) return;

      const reachedEnd = more.length < NEXT_PAGE_SIZE;
      hasMoreRef.current = !reachedEnd;
      nextOffsetRef.current = offset + more.length;

      if (more.length > 0) {
        setAllItems((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const merged = [...prev, ...more.filter((m) => !existingIds.has(m.id))];
          setCachedMediaFeed(feedKey, merged, hasMoreRef.current, nextOffsetRef.current);
          return merged;
        });
      }
    } catch {
      // ignore transient pagination error
    } finally {
      loadingMoreRef.current = false;
    }
  }, [category, feedKey, hasPermission, selectedAlbum, useDemoDeck]);

  useEffect(() => {
    if (hasPermission === null && !useDemoDeck) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        loadFeed(category, selectedAlbum, useDemoDeck, false).catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
  }, [category, selectedAlbum, useDemoDeck, hasPermission, loadFeed]);

  const visibleItems = useMemo(() => {
    return allItems.filter(
      (item) => !binIdSet.has(item.id) && !sessionHandledIds.has(item.id)
    );
  }, [allItems, binIdSet, sessionHandledIds]);

  const safeIndex =
    visibleItems.length > 0 ? Math.min(activeIndex, visibleItems.length - 1) : 0;

  // Prefetch next 3 images ahead of current Reel so swiping/scrolling is instantaneous
  useEffect(() => {
    if (visibleItems.length === 0) return;
    const upcomingUris = visibleItems
      .slice(safeIndex + 1, safeIndex + 4)
      .filter((it) => it.mediaType === 'image')
      .map((it) => it.uri);
    if (upcomingUris.length > 0) {
      Image.prefetch(upcomingUris).catch(() => {});
    }
  }, [safeIndex, visibleItems]);

  const reelItemHeight = Math.floor(
    Math.max(showRibbon ? stageHeight - RIBBON_RESERVED_HEIGHT : stageHeight, 300)
  );

  const handleGrantPermission = async () => {
    const res = await askMediaPermissions();
    setHasPermission(res.granted);
    if (res.granted) {
      setUseDemoDeck(false);
      fetchDeviceAlbums(true).then(setDeviceAlbums).catch(() => {});
      await loadFeed(category, selectedAlbum, false, true);
    } else {
      showToast('Media permission is needed to browse your gallery');
    }
  };

  const handleSwipeDelete = useCallback(
    async (item: SwipeMediaItem) => {
      setSessionHandledIds((prev) => new Set(prev).add(item.id));
      await queueMediaForDeletion(item);
    },
    [queueMediaForDeletion]
  );

  const handleSwipeKeep = useCallback(
    async (item: SwipeMediaItem) => {
      setSessionHandledIds((prev) => new Set(prev).add(item.id));
      await markMediaKept(item);
    },
    [markMediaKept]
  );

  const handleUndo = useCallback(async () => {
    const entry = await undoLastSwipe();
    if (entry) {
      setSessionHandledIds((prev) => {
        const next = new Set(prev);
        next.delete(entry.item.id);
        return next;
      });
    }
  }, [undoLastSwipe]);

  const handleMoveToVault = useCallback(
    async (item: SwipeMediaItem) => {
      if (item.isDemo) {
        showToast('Grant gallery permission to lock real media into Private Vault');
        return;
      }
      const moved = await moveMediaToPrivateVault(item, false);
      showToast(
        moved ? `Locked "${item.filename}" in Private Vault!` : 'Could not lock item in Vault'
      );
    },
    [showToast]
  );

  const handleShare = useCallback(
    async (item: SwipeMediaItem) => {
      try {
        if (item.isDemo) {
          showToast('Demo item — grant gallery access to share real files');
          return;
        }
        const available = await Sharing.isAvailableAsync();
        if (!available) {
          showToast('Sharing is unavailable on this device');
          return;
        }
        await Sharing.shareAsync(item.uri);
      } catch {
        showToast('Could not open share sheet');
      }
    },
    [showToast]
  );

  const onAreaLayout = (e: LayoutChangeEvent) => {
    const h = Math.floor(e.nativeEvent.layout.height);
    if (h > 260) setStageHeight(h);
  };

  const handleRibbonSelect = useCallback(
    (index: number) => {
      setActiveIndex(index);
      try {
        reelsListRef.current?.scrollToOffset({
          offset: index * reelItemHeight,
          animated: true,
        });
      } catch {
        // ignore if list hasn't measured yet
      }
    },
    [reelItemHeight]
  );

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
      const idx = viewableItems[0]?.index;
      if (typeof idx === 'number' && idx >= 0) {
        setActiveIndex(idx);
      }
    },
    []
  );

  const usedPercent = Math.min(Math.max(storageStats?.usedPercent ?? 0, 0), 100);
  const sourceLabel =
    selectedAlbum ??
    CATEGORIES.find((c) => c.id === category)?.label ??
    'All Media';

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <GlassBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        {/* Row 1: Brand + Ribbon Toggle + Review Bin */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Image
              source={require('../../../assets/logo-badge.png')}
              style={styles.brandLogo}
              contentFit="cover"
            />
            <Text style={[styles.brand, { color: theme.text }]} numberOfLines={1}>
              SwipeVault
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              style={[
                styles.glassChipBtn,
                {
                  backgroundColor: showRibbon ? theme.primarySoft : theme.glassFill,
                  borderColor: showRibbon ? theme.primary : theme.glassBorder,
                },
              ]}
              onPress={() => setShowRibbon((v) => !v)}
            >
              <Ionicons
                name="film-outline"
                size={15}
                color={showRibbon ? theme.primary : theme.text}
              />
              <Text
                style={[
                  styles.modeToggleText,
                  { color: showRibbon ? theme.primary : theme.text },
                ]}
              >
                Ribbon
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.binPill,
                {
                  backgroundColor: reviewBin.length > 0 ? theme.danger : theme.glassFill,
                  borderColor: reviewBin.length > 0 ? theme.danger : theme.glassBorder,
                },
              ]}
              onPress={() => router.push('/review-bin')}
            >
              <Ionicons
                name="trash-outline"
                size={14}
                color={reviewBin.length > 0 ? '#FFFFFF' : theme.textSecondary}
              />
              <Text
                style={[
                  styles.binPillText,
                  { color: reviewBin.length > 0 ? '#FFFFFF' : theme.textSecondary },
                ]}
                numberOfLines={1}
              >
                {reviewBin.length > 0 ? `${reviewBin.length} • ${formatBytes(binBytes, 0)}` : 'Bin'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Row 2: Frosted Glass Storage Strip */}
        {storageStats && (
          <Pressable style={styles.storageStripWrap} onPress={() => router.push('/storage')}>
            <GlassCard borderRadius={14} intensity={26} contentStyle={styles.storageStripInner}>
              <View style={styles.storageStripLeft}>
                <Ionicons
                  name="hardware-chip-outline"
                  size={14}
                  color={usedPercent >= 85 ? theme.danger : theme.primary}
                />
                <Text style={[styles.storageStripText, { color: theme.text }]} numberOfLines={1}>
                  {formatBytes(storageStats.freeBytes)} free
                </Text>
                <View style={[styles.miniBarTrack, { backgroundColor: theme.surfaceMuted }]}>
                  <LinearGradient
                    colors={usedPercent >= 85 ? ['#F43F5E', '#FB7185'] : ['#6366F1', '#EC4899']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.miniBarFill, { width: `${usedPercent}%` }]}
                  />
                </View>
                <Text style={[styles.storageStripPct, { color: theme.textMuted }]}>
                  {Math.round(usedPercent)}%
                </Text>
              </View>

              <View style={styles.storageStripRight}>
                <Text style={[styles.storageStripAction, { color: theme.primary }]}>Storage</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.primary} />
              </View>
            </GlassCard>
          </Pressable>
        )}

        {/* Automatic Hybrid OTA + Firebase Remote Config Play Store Update Banner */}
        <UpdateBanner />

        {/* Category & Album Filter Rail */}
        <View style={styles.categoryWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryList}
          >
            {CATEGORIES.map((cat) => {
              const active = !selectedAlbum && category === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => {
                    setSelectedAlbum(null);
                    setCategory(cat.id);
                    setSessionHandledIds(new Set());
                    setActiveIndex(0);
                  }}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active ? theme.primary : theme.glassFill,
                      borderColor: active ? theme.primary : theme.glassBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={cat.icon}
                    size={13}
                    color={active ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.categoryLabel,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </Pressable>
              );
            })}

            {deviceAlbums.slice(0, 12).map((alb, idx) => {
              const active = selectedAlbum === alb.title;
              return (
                <Pressable
                  key={`album-${alb.id}-${idx}`}
                  onPress={() => {
                    setSelectedAlbum(alb.title);
                    setSessionHandledIds(new Set());
                    setActiveIndex(0);
                  }}
                  style={[
                    styles.categoryChip,
                    {
                      backgroundColor: active ? '#EC4899' : theme.glassFill,
                      borderColor: active ? '#EC4899' : theme.glassBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name="albums-outline"
                    size={13}
                    color={active ? '#FFFFFF' : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.categoryLabel,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {alb.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Instagram Reels-Style Vertical Scroll Feed + Left/Right Swipe + 2-Way Filmstrip Ribbon */}
        <View style={styles.stage} onLayout={onAreaLayout}>
          {loading ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={[styles.stateSub, { color: theme.textMuted }]}>
                Loading your offline media...
              </Text>
            </View>
          ) : !hasPermission && !useDemoDeck ? (
            <GlassCard style={styles.onboardingWrap} contentStyle={styles.onboardingCard}>
              <View style={[styles.iconHalo, { backgroundColor: theme.primarySoft }]}>
                <Ionicons name="images" size={38} color={theme.primary} />
              </View>
              <Text style={[styles.stateTitle, { color: theme.text }]}>
                Scroll Reels & Swipe Clean Offline
              </Text>
              <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                Scroll vertically through your photos & videos like Instagram Reels, swipe left to
                delete or right to keep, and scrub albums with the live glass ribbon.
              </Text>

              <Pressable
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                onPress={handleGrantPermission}
              >
                <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Allow Media Access</Text>
              </Pressable>

              <Pressable
                style={[styles.secondaryBtn, { borderColor: theme.glassBorder }]}
                onPress={() => setUseDemoDeck(true)}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                  Try Interactive Demo Reels
                </Text>
              </Pressable>
            </GlassCard>
          ) : visibleItems.length === 0 ? (
            <GlassCard style={styles.onboardingWrap} contentStyle={styles.onboardingCard}>
              <View style={[styles.iconHalo, { backgroundColor: theme.successSoft }]}>
                <Ionicons name="checkmark-done-circle" size={42} color={theme.success} />
              </View>
              <Text style={[styles.stateTitle, { color: theme.text }]}>All Caught Up!</Text>
              <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                You’ve reviewed every item in {sourceLabel}.
                {reviewBin.length > 0
                  ? ` Ready to reclaim ${formatBytes(binBytes)} from ${reviewBin.length} queued items!`
                  : ' Pick another album or check Storage for junk & cache.'}
              </Text>

              {reviewBin.length > 0 && (
                <Pressable
                  style={[styles.primaryBtn, { backgroundColor: theme.danger }]}
                  onPress={() => router.push('/review-bin')}
                >
                  <Ionicons name="trash" size={18} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    Review & Free {formatBytes(binBytes)}
                  </Text>
                </Pressable>
              )}

              <Pressable
                style={[styles.secondaryBtn, { borderColor: theme.glassBorder }]}
                onPress={() => {
                  setSessionHandledIds(new Set());
                  loadFeed(category, selectedAlbum, useDemoDeck, true);
                }}
              >
                <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                  Refresh {sourceLabel}
                </Text>
              </Pressable>
            </GlassCard>
          ) : (
            <View style={styles.reelsColumn}>
              {/* Vertical Instagram Reels Paged Feed with Native Gesture-Handler FlatList */}
              <View style={{ height: reelItemHeight }}>
                <GestureFlatList
                  ref={reelsListRef}
                  data={visibleItems}
                  keyExtractor={(item) => item.id}
                  pagingEnabled
                  bounces={false}
                  overScrollMode="never"
                  decelerationRate="fast"
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled
                  windowSize={5}
                  initialNumToRender={2}
                  maxToRenderPerBatch={2}
                  removeClippedSubviews
                  onEndReached={loadMoreFeed}
                  onEndReachedThreshold={0.6}
                  getItemLayout={(_, index) => ({
                    length: reelItemHeight,
                    offset: reelItemHeight * index,
                    index,
                  })}
                  onScrollToIndexFailed={({ index }) => {
                    reelsListRef.current?.scrollToOffset({
                      offset: index * reelItemHeight,
                      animated: false,
                    });
                  }}
                  onViewableItemsChanged={onViewableItemsChanged}
                  viewabilityConfig={VIEWABILITY_CONFIG}
                  renderItem={({ item, index }) => (
                    <View style={{ height: reelItemHeight, paddingBottom: 4 }}>
                      <SwipeMediaCard
                        item={item}
                        flags={flags[item.id]}
                        isActive={index === safeIndex}
                        autoPlayVideos={settings.autoPlayVideos}
                        canUndo={swipeUndoStack.length > 0}
                        showShare={adminUnlocked}
                        height={Math.max(reelItemHeight - 4, 280)}
                        onSwipeDelete={handleSwipeDelete}
                        onSwipeKeep={handleSwipeKeep}
                        onToggleLike={toggleLike}
                        onToggleBookmark={toggleBookmark}
                        onSaveToGallery={(it) => saveToGallery(it)}
                        onMoveToVault={handleMoveToVault}
                        onShare={handleShare}
                        onUndo={handleUndo}
                      />
                    </View>
                  )}
                />
              </View>

              {/* 2-Way Synced Frosted-Glass Media Scroll Ribbon */}
              {showRibbon && (
                <MediaRibbon
                  items={visibleItems}
                  activeIndex={safeIndex}
                  flags={flags}
                  sourceLabel={sourceLabel}
                  onSelectIndex={handleRibbonSelect}
                />
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  brandLogo: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  brand: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  glassChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  binPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  binPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  storageStripWrap: {
    marginHorizontal: 14,
    marginBottom: 8,
  },
  storageStripInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    gap: 10,
  },
  storageStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  storageStripText: {
    fontSize: 12,
    fontWeight: '800',
  },
  miniBarTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    maxWidth: 88,
  },
  miniBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  storageStripPct: {
    fontSize: 11,
    fontWeight: '700',
  },
  storageStripRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  storageStripAction: {
    fontSize: 12,
    fontWeight: '800',
  },
  categoryWrap: {
    paddingBottom: 8,
  },
  categoryList: {
    paddingHorizontal: 14,
    gap: 7,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  stage: {
    flex: 1,
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  reelsColumn: {
    flex: 1,
    justifyContent: 'space-between',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  onboardingWrap: {
    marginTop: 24,
  },
  onboardingCard: {
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  iconHalo: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  stateSub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryBtn: {
    width: '100%',
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryBtn: {
    width: '100%',
    height: 46,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
