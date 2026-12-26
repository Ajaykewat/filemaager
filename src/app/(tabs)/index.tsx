import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { SwipeMediaCard } from '@/components/SwipeMediaCard';
import { UpdateBanner } from '@/components/UpdateBanner';
import {
  askMediaPermissions,
  checkMediaPermissions,
  DEMO_SWIPE_ITEMS,
  fetchMediaByCategory,
} from '@/services/mediaService';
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

export default function SwipeFeedScreen() {
  const theme = useTheme();
  const storageStats = useAppStore((s) => s.storageStats);
  const flags = useAppStore((s) => s.flags);
  const reviewBin = useAppStore((s) => s.reviewBin);
  const swipeUndoStack = useAppStore((s) => s.swipeUndoStack);
  const settings = useAppStore((s) => s.settings);

  const queueMediaForDeletion = useAppStore((s) => s.queueMediaForDeletion);
  const markMediaKept = useAppStore((s) => s.markMediaKept);
  const undoLastSwipe = useAppStore((s) => s.undoLastSwipe);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const saveToGallery = useAppStore((s) => s.saveToGallery);
  const showToast = useAppStore((s) => s.showToast);

  const [category, setCategory] = useState<SwipeCategory>('all');
  const [viewMode, setViewMode] = useState<'deck' | 'reels'>('deck');
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [useDemoDeck, setUseDemoDeck] = useState(false);
  const [loading, setLoading] = useState(true);
  const [allItems, setAllItems] = useState<SwipeMediaItem[]>([]);
  const [sessionHandledIds, setSessionHandledIds] = useState<Set<string>>(new Set());
  const [cardAreaHeight, setCardAreaHeight] = useState(540);
  const [activeReelId, setActiveReelId] = useState<string | null>(null);

  const binIdSet = useMemo(() => new Set(reviewBin.map((i) => i.id)), [reviewBin]);
  const binBytes = useMemo(
    () => reviewBin.reduce((sum, item) => sum + item.sizeBytes, 0),
    [reviewBin]
  );

  const loadFeed = useCallback(
    async (selectedCategory: SwipeCategory, demoOverride = false) => {
      setLoading(true);
      try {
        if (demoOverride) {
          setAllItems(DEMO_SWIPE_ITEMS);
          setActiveReelId(DEMO_SWIPE_ITEMS[0]?.id ?? null);
          setLoading(false);
          return;
        }
        const perm = await checkMediaPermissions();
        setHasPermission(perm.granted);
        if (!perm.granted) {
          setAllItems([]);
          setLoading(false);
          return;
        }
        const fetched = await fetchMediaByCategory(selectedCategory, 80, 0);
        setAllItems(fetched);
        setActiveReelId(fetched[0]?.id ?? null);
      } catch {
        setAllItems([]);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (useDemoDeck) {
          if (active) {
            setAllItems(DEMO_SWIPE_ITEMS);
            setActiveReelId(DEMO_SWIPE_ITEMS[0]?.id ?? null);
            setLoading(false);
          }
          return;
        }
        const perm = await checkMediaPermissions();
        if (!active) return;
        setHasPermission(perm.granted);
        if (!perm.granted) {
          setAllItems([]);
          setLoading(false);
          return;
        }
        const fetched = await fetchMediaByCategory(category, 80, 0);
        if (!active) return;
        setAllItems(fetched);
        setActiveReelId(fetched[0]?.id ?? null);
      } catch {
        if (active) setAllItems([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [category, useDemoDeck]);

  const visibleItems = useMemo(() => {
    return allItems.filter(
      (item) => !binIdSet.has(item.id) && !sessionHandledIds.has(item.id)
    );
  }, [allItems, binIdSet, sessionHandledIds]);

  const handleGrantPermission = async () => {
    const res = await askMediaPermissions();
    setHasPermission(res.granted);
    if (res.granted) {
      setUseDemoDeck(false);
      await loadFeed(category, false);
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
    if (h > 260) setCardAreaHeight(h);
  };

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item: SwipeMediaItem }[] }) => {
      const first = viewableItems[0]?.item;
      if (first) setActiveReelId(first.id);
    },
    []
  );

  const topCard = visibleItems[0];
  const nextCard = visibleItems[1];

  const usedPercent = Math.min(Math.max(storageStats?.usedPercent ?? 0, 0), 100);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={['top', 'left', 'right']}
    >
      {/* Row 1: Brand + Mode Toggle + Review Bin (Zero Overlap at Any Width) */}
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
          {/* Mode Toggle: Swipe Deck vs Vertical Reels Scroll */}
          <Pressable
            style={[
              styles.modeToggle,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => setViewMode((m) => (m === 'deck' ? 'reels' : 'deck'))}
          >
            <Ionicons
              name={viewMode === 'deck' ? 'albums-outline' : 'swap-vertical'}
              size={15}
              color={theme.text}
            />
            <Text style={[styles.modeToggleText, { color: theme.text }]}>
              {viewMode === 'deck' ? 'Deck' : 'Reels'}
            </Text>
          </Pressable>

          {/* Batch Review Bin Pill */}
          <Pressable
            style={[
              styles.binPill,
              {
                backgroundColor: reviewBin.length > 0 ? theme.danger : theme.surfaceElevated,
                borderColor: reviewBin.length > 0 ? theme.danger : theme.border,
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

      {/* Row 2: Dedicated Live Storage Status Bar (Tappable -> Storage Dashboard) */}
      {storageStats && (
        <Pressable
          style={[
            styles.storageStrip,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          onPress={() => router.push('/storage')}
        >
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
        </Pressable>
      )}

      {/* Automatic Hybrid OTA + Firebase Remote Config Play Store Update Banner */}
      <UpdateBanner />

      {/* Category Filter Rail */}
      <View style={styles.categoryWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryList}
        >
          {CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  setCategory(cat.id);
                  setSessionHandledIds(new Set());
                }}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Ionicons
                  name={cat.icon}
                  size={14}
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
        </ScrollView>
      </View>

      {/* Main Media Triage Stage */}
      <View style={styles.stage} onLayout={onAreaLayout}>
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={theme.primary} />
            <Text style={[styles.stateSub, { color: theme.textMuted }]}>
              Loading your offline media...
            </Text>
          </View>
        ) : !hasPermission && !useDemoDeck ? (
          <View style={[styles.onboardingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.iconHalo, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="images" size={38} color={theme.primary} />
            </View>
            <Text style={[styles.stateTitle, { color: theme.text }]}>
              Swipe Clean Your Gallery Offline
            </Text>
            <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
              Swipe left to queue unwanted photos & videos in your Batch Review Bin, swipe right to
              keep, or double-tap to like and bookmark — 100% private and offline.
            </Text>

            <Pressable
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              onPress={handleGrantPermission}
            >
              <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Allow Media Access</Text>
            </Pressable>

            <Pressable
              style={[styles.secondaryBtn, { borderColor: theme.border }]}
              onPress={() => setUseDemoDeck(true)}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                Try Interactive Demo Deck
              </Text>
            </Pressable>
          </View>
        ) : visibleItems.length === 0 ? (
          <View style={[styles.onboardingCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.iconHalo, { backgroundColor: theme.successSoft }]}>
              <Ionicons name="checkmark-done-circle" size={42} color={theme.success} />
            </View>
            <Text style={[styles.stateTitle, { color: theme.text }]}>
              All Caught Up!
            </Text>
            <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
              You’ve reviewed every item in this category.
              {reviewBin.length > 0
                ? ` Ready to reclaim ${formatBytes(binBytes)} from ${reviewBin.length} queued items!`
                : ' Switch category or check Storage for junk & cache.'}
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
              style={[styles.secondaryBtn, { borderColor: theme.border }]}
              onPress={() => {
                setSessionHandledIds(new Set());
                loadFeed(category, useDemoDeck);
              }}
            >
              <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                Refresh Category
              </Text>
            </Pressable>
          </View>
        ) : viewMode === 'deck' ? (
          <View style={styles.deckWrapper}>
            {/* Subtle background peek card */}
            {nextCard && (
              <View
                style={[styles.peekCard, { height: Math.max(cardAreaHeight - 12, 320) }]}
                pointerEvents="none"
              >
                <SwipeMediaCard
                  item={nextCard}
                  flags={flags[nextCard.id]}
                  isActive={false}
                  autoPlayVideos={false}
                  canUndo={false}
                  height={Math.max(cardAreaHeight - 12, 320)}
                  onSwipeDelete={() => {}}
                  onSwipeKeep={() => {}}
                  onToggleLike={() => {}}
                  onToggleBookmark={() => {}}
                  onSaveToGallery={() => {}}
                  onShare={() => {}}
                  onUndo={() => {}}
                />
              </View>
            )}

            {topCard && (
              <SwipeMediaCard
                key={topCard.id}
                item={topCard}
                flags={flags[topCard.id]}
                isActive={true}
                autoPlayVideos={settings.autoPlayVideos}
                canUndo={swipeUndoStack.length > 0}
                height={Math.max(cardAreaHeight - 8, 320)}
                onSwipeDelete={handleSwipeDelete}
                onSwipeKeep={handleSwipeKeep}
                onToggleLike={toggleLike}
                onToggleBookmark={toggleBookmark}
                onSaveToGallery={(it) => saveToGallery(it)}
                onShare={handleShare}
                onUndo={handleUndo}
              />
            )}
          </View>
        ) : (
          <FlatList
            data={visibleItems}
            keyExtractor={(item) => item.id}
            pagingEnabled
            decelerationRate="fast"
            showsVerticalScrollIndicator={false}
            snapToInterval={cardAreaHeight}
            snapToAlignment="start"
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            renderItem={({ item }) => (
              <View style={{ height: cardAreaHeight, paddingBottom: 8 }}>
                <SwipeMediaCard
                  item={item}
                  flags={flags[item.id]}
                  isActive={activeReelId === item.id}
                  autoPlayVideos={settings.autoPlayVideos}
                  canUndo={swipeUndoStack.length > 0}
                  height={Math.max(cardAreaHeight - 10, 320)}
                  onSwipeDelete={handleSwipeDelete}
                  onSwipeKeep={handleSwipeKeep}
                  onToggleLike={toggleLike}
                  onToggleBookmark={toggleBookmark}
                  onSaveToGallery={(it) => saveToGallery(it)}
                  onShare={handleShare}
                  onUndo={handleUndo}
                />
              </View>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  storageStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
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
  modeToggle: {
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
  categoryWrap: {
    paddingBottom: 10,
  },
  categoryList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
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
  deckWrapper: {
    flex: 1,
    justifyContent: 'center',
  },
  peekCard: {
    position: 'absolute',
    left: 10,
    right: 10,
    top: 10,
    opacity: 0.45,
    transform: [{ scale: 0.96 }],
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  onboardingCard: {
    marginTop: 28,
    borderRadius: 24,
    borderWidth: 1,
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
