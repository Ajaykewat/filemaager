import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { moveMediaToPrivateVault } from '@/services/vaultService';
import { formatBytes, formatRelativeDate } from '@/utils/format';
import type { MediaFlags, SwipeMediaItem } from '@/types/media';

type CollectionTab = 'bookmarked' | 'liked' | 'kept';

const GRID_GAP = 4;
const TILE_SIZE = Math.floor((Dimensions.get('window').width - 32 - GRID_GAP * 2) / 3);

function flagToMediaItem(flag: MediaFlags): SwipeMediaItem {
  return {
    id: flag.assetId,
    uri: flag.uri,
    filename: flag.filename,
    mediaType: flag.mediaType,
    width: 1080,
    height: 1440,
    duration: 0,
    creationTime: flag.updatedAt,
    modificationTime: flag.updatedAt,
    sizeBytes: flag.sizeBytes,
    isDemo: flag.assetId.startsWith('demo-'),
  };
}

export default function SavedCollectionsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const flags = useAppStore((s) => s.flags);
  const adminUnlocked = useAppStore((s) => s.adminUnlocked);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const toggleBookmark = useAppStore((s) => s.toggleBookmark);
  const saveToGallery = useAppStore((s) => s.saveToGallery);
  const showToast = useAppStore((s) => s.showToast);

  const [tab, setTab] = useState<CollectionTab>('bookmarked');
  const [selected, setSelected] = useState<MediaFlags | null>(null);

  const allFlagValues = useMemo(() => Object.values(flags), [flags]);

  const counts = useMemo(
    () => ({
      bookmarked: allFlagValues.filter((f) => f.bookmarked).length,
      liked: allFlagValues.filter((f) => f.liked).length,
      kept: allFlagValues.filter((f) => f.kept).length,
    }),
    [allFlagValues]
  );

  const items = useMemo(() => {
    return allFlagValues
      .filter((f) => f[tab])
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [allFlagValues, tab]);

  const activeSelected = selected ? flags[selected.assetId] ?? selected : null;

  const handleShare = async (flag: MediaFlags) => {
    if (flag.assetId.startsWith('demo-')) {
      showToast('Demo item — grant gallery permission to share real media');
      return;
    }
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(flag.uri);
    }
  };

  const handleLockToVault = async (flag: MediaFlags) => {
    if (flag.assetId.startsWith('demo-')) {
      showToast('Demo items cannot be moved to Private Vault');
      return;
    }
    const moved = await moveMediaToPrivateVault(flagToMediaItem(flag), false);
    if (moved) {
      setSelected(null);
      showToast('Locked copy saved in Private Vault!');
    } else {
      showToast('Could not move item to Private Vault');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <GlassBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Saved Collections</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Your bookmarked, liked, and kept photos & videos
        </Text>
      </View>

      {/* Biometric + PIN Private Vault Banner */}
      <Pressable style={styles.vaultBannerWrap} onPress={() => router.push('/vault')}>
        <GlassCard borderRadius={18} contentStyle={styles.vaultBanner}>
          <View style={[styles.vaultIcon, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="shield-checkmark" size={20} color={theme.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.vaultTitle, { color: theme.text }]}>Private Media Vault</Text>
            <Text style={[styles.vaultSub, { color: theme.textMuted }]}>
              Biometric + PIN lock • Hidden offline sandbox
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.primary} />
        </GlassCard>
      </Pressable>

      {/* Instagram-style Segmented Bar */}
      <View style={[styles.segmentBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {(
          [
            { id: 'bookmarked', label: 'Bookmarks', icon: 'bookmark' },
            { id: 'liked', label: 'Liked', icon: 'heart' },
            { id: 'kept', label: 'Kept', icon: 'checkmark-circle' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <Pressable
              key={item.id}
              style={[
                styles.segmentBtn,
                active && { backgroundColor: theme.primary },
              ]}
              onPress={() => setTab(item.id)}
            >
              <Ionicons
                name={item.icon}
                size={15}
                color={active ? '#FFFFFF' : theme.textSecondary}
              />
              <Text
                style={[
                  styles.segmentLabel,
                  { color: active ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                {item.label} ({counts[item.id]})
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.assetId}
        numColumns={3}
        windowSize={5}
        initialNumToRender={15}
        maxToRenderPerBatch={15}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.gridRow}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceElevated }]}>
              <Ionicons
                name={
                  tab === 'bookmarked'
                    ? 'bookmark-outline'
                    : tab === 'liked'
                      ? 'heart-outline'
                      : 'checkmark-done-outline'
                }
                size={36}
                color={theme.primary}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              No {tab === 'bookmarked' ? 'Bookmarks' : tab === 'liked' ? 'Liked Media' : 'Kept Media'} Yet
            </Text>
            <Text style={[styles.emptySub, { color: theme.textMuted }]}>
              Use the Instagram-style action rail or double-tap any photo or video in the Swipe tab
              to organize your favorites here.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.tile} onPress={() => setSelected(item)}>
            <Image
              source={{ uri: item.uri }}
              recyclingKey={item.assetId}
              style={styles.tileImg}
              contentFit="cover"
              allowDownscaling
              decodeFormat="rgb"
              cachePolicy="disk"
            />
            {item.mediaType === 'video' && (
              <View style={styles.tileBadge}>
                <Ionicons name="videocam" size={12} color="#FFFFFF" />
              </View>
            )}
            <View style={styles.tileCornerIcons}>
              {item.liked && <Ionicons name="heart" size={13} color="#FB7185" />}
              {item.bookmarked && <Ionicons name="bookmark" size={13} color="#FBBF24" />}
            </View>
          </Pressable>
        )}
      />

      {/* Fullscreen Lightbox Preview Modal */}
      <Modal visible={activeSelected !== null} transparent animationType="fade" statusBarTranslucent>
        {activeSelected && (
          <View
            style={[
              styles.lightbox,
              {
                paddingTop: Math.max(insets.top, 16),
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            <View style={styles.lightboxSafe}>
              <View style={styles.lightboxTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lightboxTitle} numberOfLines={1}>
                    {activeSelected.filename}
                  </Text>
                  <Text style={styles.lightboxSub}>
                    {formatBytes(activeSelected.sizeBytes)} •{' '}
                    {formatRelativeDate(activeSelected.updatedAt)}
                    {activeSelected.savedAlbum ? ` • Album: ${activeSelected.savedAlbum}` : ''}
                  </Text>
                </View>
                <Pressable style={styles.closeCircle} onPress={() => setSelected(null)}>
                  <Ionicons name="close" size={22} color="#FFFFFF" />
                </Pressable>
              </View>

              <Image
                source={{ uri: activeSelected.uri }}
                recyclingKey={activeSelected.assetId}
                style={styles.lightboxImage}
                contentFit="contain"
                allowDownscaling
                decodeFormat="rgb"
                cachePolicy="disk"
              />

              <View style={styles.lightboxBar}>
                <Pressable
                  style={styles.lightboxAction}
                  onPress={() => toggleLike(flagToMediaItem(activeSelected))}
                >
                  <Ionicons
                    name={activeSelected.liked ? 'heart' : 'heart-outline'}
                    size={24}
                    color={activeSelected.liked ? '#FB7185' : '#FFFFFF'}
                  />
                  <Text style={styles.lightboxActionText}>Like</Text>
                </Pressable>

                <Pressable
                  style={styles.lightboxAction}
                  onPress={() => toggleBookmark(flagToMediaItem(activeSelected))}
                >
                  <Ionicons
                    name={activeSelected.bookmarked ? 'bookmark' : 'bookmark-outline'}
                    size={23}
                    color={activeSelected.bookmarked ? '#FBBF24' : '#FFFFFF'}
                  />
                  <Text style={styles.lightboxActionText}>Bookmark</Text>
                </Pressable>

                <Pressable
                  style={styles.lightboxAction}
                  onPress={() => saveToGallery(flagToMediaItem(activeSelected))}
                >
                  <Ionicons name="albums-outline" size={23} color="#34D399" />
                  <Text style={styles.lightboxActionText}>Save Album</Text>
                </Pressable>

                <Pressable
                  style={styles.lightboxAction}
                  onPress={() => handleLockToVault(activeSelected)}
                >
                  <Ionicons name="lock-closed-outline" size={22} color="#A78BFA" />
                  <Text style={styles.lightboxActionText}>Vault</Text>
                </Pressable>

                {adminUnlocked && (
                  <Pressable
                    style={styles.lightboxAction}
                    onPress={() => handleShare(activeSelected)}
                  >
                    <Ionicons name="paper-plane-outline" size={22} color="#FFFFFF" />
                    <Text style={styles.lightboxActionText}>Share</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        )}
      </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  title: {
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  vaultBannerWrap: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  vaultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  vaultIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  vaultSub: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  segmentBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 14,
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
    gap: 5,
    paddingVertical: 10,
    borderRadius: 12,
  },
  segmentLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  gridContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  tileImg: {
    width: '100%',
    height: '100%',
  },
  tileBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    padding: 4,
    borderRadius: 8,
  },
  tileCornerIcons: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 999,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 64,
    paddingHorizontal: 28,
    gap: 12,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  lightbox: {
    flex: 1,
    backgroundColor: '#050811',
  },
  lightboxSafe: {
    flex: 1,
    justifyContent: 'space-between',
  },
  lightboxTop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  lightboxTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  lightboxSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  closeCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    flex: 1,
    width: '100%',
  },
  lightboxBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  lightboxAction: {
    alignItems: 'center',
    gap: 4,
  },
  lightboxActionText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
});
