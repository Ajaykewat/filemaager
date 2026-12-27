import React from 'react';
import {
  Dimensions,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MediaVideoPlayer } from '@/components/MediaVideoPlayer';
import { formatBytes, formatRelativeDate } from '@/utils/format';
import type { MediaFlags, SwipeMediaItem } from '@/types/media';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.27;

interface SwipeMediaCardProps {
  item: SwipeMediaItem;
  flags?: MediaFlags;
  isActive: boolean;
  autoPlayVideos: boolean;
  canUndo: boolean;
  showShare?: boolean;
  height: number;
  onSwipeDelete: (item: SwipeMediaItem) => void;
  onSwipeKeep: (item: SwipeMediaItem) => void;
  onToggleLike: (item: SwipeMediaItem) => void;
  onToggleBookmark: (item: SwipeMediaItem) => void;
  onSaveToGallery: (item: SwipeMediaItem) => void;
  onMoveToVault?: (item: SwipeMediaItem) => void;
  onShare: (item: SwipeMediaItem) => void;
  onUndo: () => void;
}

export const SwipeMediaCard = React.memo(function SwipeMediaCard({
  item,
  flags,
  isActive,
  autoPlayVideos,
  canUndo,
  showShare = false,
  height,
  onSwipeDelete,
  onSwipeKeep,
  onToggleLike,
  onToggleBookmark,
  onSaveToGallery,
  onMoveToVault,
  onShare,
  onUndo,
}: SwipeMediaCardProps) {
  const translateX = useSharedValue(0);
  const heartBurstScale = useSharedValue(0);
  const heartBurstOpacity = useSharedValue(0);

  const liked = flags?.liked ?? Boolean(item.isSystemFavorite);
  const bookmarked = flags?.bookmarked ?? false;
  const savedAlbum = flags?.savedAlbum ?? null;

  const triggerDelete = () => {
    translateX.value = withTiming(-SCREEN_WIDTH * 1.25, { duration: 220 }, (finished) => {
      if (finished) {
        scheduleOnRN(onSwipeDelete, item);
      }
    });
  };

  const triggerKeep = () => {
    translateX.value = withTiming(SCREEN_WIDTH * 1.25, { duration: 220 }, (finished) => {
      if (finished) {
        scheduleOnRN(onSwipeKeep, item);
      }
    });
  };

  const triggerDoubleTapLike = () => {
    if (!liked) {
      onToggleLike(item);
    }
  };

  const panGesture = Gesture.Pan()
    .activeOffsetX([-24, 24])
    .failOffsetY([-8, 8])
    .onUpdate((event) => {
      translateX.value = event.translationX;
    })
    .onEnd((event) => {
      const shouldDelete =
        event.translationX < -SWIPE_THRESHOLD || event.velocityX < -650;
      const shouldKeep =
        event.translationX > SWIPE_THRESHOLD || event.velocityX > 650;

      if (shouldDelete) {
        translateX.value = withTiming(-SCREEN_WIDTH * 1.3, { duration: 220 }, (finished) => {
          if (finished) {
            scheduleOnRN(onSwipeDelete, item);
          }
        });
      } else if (shouldKeep) {
        translateX.value = withTiming(SCREEN_WIDTH * 1.3, { duration: 220 }, (finished) => {
          if (finished) {
            scheduleOnRN(onSwipeKeep, item);
          }
        });
      } else {
        translateX.value = withSpring(0, { damping: 18, stiffness: 220 });
      }
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(250)
    .onStart(() => {
      heartBurstOpacity.value = 1;
      heartBurstScale.value = withSequence(
        withSpring(1.25, { damping: 10, stiffness: 240 }),
        withTiming(0.95, { duration: 120 }),
        withTiming(0, { duration: 240 })
      );
      heartBurstOpacity.value = withSequence(
        withTiming(1, { duration: 80 }),
        withTiming(0, { duration: 480 })
      );
      scheduleOnRN(triggerDoubleTapLike);
    });

  const composedGesture = Gesture.Simultaneous(panGesture, doubleTapGesture);

  const cardAnimatedStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-SCREEN_WIDTH, 0, SCREEN_WIDTH],
      [-11, 0, 11],
      Extrapolation.CLAMP
    );
    return {
      transform: [{ translateX: translateX.value }, { rotate: `${rotate}deg` }],
    };
  });

  const deleteBadgeStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLD, -24, 0],
      [1, 0.35, 0],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [-SWIPE_THRESHOLD, 0],
      [1.06, 0.78],
      Extrapolation.CLAMP
    );
    return { opacity, transform: [{ scale }, { rotate: '12deg' }] };
  });

  const keepBadgeStyle = useAnimatedStyle(() => {
    const opacity = interpolate(
      translateX.value,
      [0, 24, SWIPE_THRESHOLD],
      [0, 0.35, 1],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      translateX.value,
      [0, SWIPE_THRESHOLD],
      [0.78, 1.06],
      Extrapolation.CLAMP
    );
    return { opacity, transform: [{ scale }, { rotate: '-12deg' }] };
  });

  const heartBurstStyle = useAnimatedStyle(() => ({
    opacity: heartBurstOpacity.value,
    transform: [{ scale: heartBurstScale.value }],
  }));

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View style={[styles.card, { height }, cardAnimatedStyle]}>
        {/* Media Canvas — mount at most ONE native ExoPlayer (active card only) & downsample photos for constant RAM */}
        {item.mediaType === 'video' && isActive ? (
          <MediaVideoPlayer
            uri={item.uri}
            duration={item.duration}
            isActive={isActive}
            autoPlay={autoPlayVideos}
          />
        ) : (
          <View style={StyleSheet.absoluteFill}>
            <Image
              source={{ uri: item.uri }}
              recyclingKey={item.id}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={120}
              allowDownscaling
              decodeFormat="rgb"
              cachePolicy="disk"
            />
            {item.mediaType === 'video' && (
              <View style={styles.inactiveVideoBadge} pointerEvents="none">
                <Ionicons name="play" size={32} color="#FFFFFF" />
              </View>
            )}
          </View>
        )}

        {/* Top & Bottom Scrim Gradients for Instagram/Reels Legibility */}
        <LinearGradient
          colors={['rgba(0,0,0,0.48)', 'transparent', 'transparent', 'rgba(0,0,0,0.86)']}
          locations={[0, 0.22, 0.56, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Swipe DELETE Overlay Stamp */}
        <Animated.View style={[styles.stamp, styles.deleteStamp, deleteBadgeStyle]} pointerEvents="none">
          <Ionicons name="trash" size={24} color="#FFFFFF" />
          <Text style={styles.stampText}>DELETE</Text>
        </Animated.View>

        {/* Swipe KEEP Overlay Stamp */}
        <Animated.View style={[styles.stamp, styles.keepStamp, keepBadgeStyle]} pointerEvents="none">
          <Ionicons name="checkmark-circle" size={24} color="#FFFFFF" />
          <Text style={styles.stampText}>KEEP</Text>
        </Animated.View>

        {/* Double-Tap Heart Burst */}
        <Animated.View style={[styles.heartBurst, heartBurstStyle]} pointerEvents="none">
          <Ionicons name="heart" size={96} color="#FB7185" />
        </Animated.View>

        {/* Top-Right Size & Type Chip */}
        <View style={styles.topRightMeta}>
          <View style={styles.sizeBadge}>
            <Text style={styles.sizeBadgeText}>{formatBytes(item.sizeBytes)}</Text>
          </View>
          {item.isDemo && (
            <View style={[styles.sizeBadge, styles.demoBadge]}>
              <Text style={styles.sizeBadgeText}>DEMO</Text>
            </View>
          )}
        </View>

        {/* Instagram-Style Right Floating Action Rail */}
        <View style={styles.actionRail}>
          <Pressable style={styles.railBtn} onPress={() => onToggleLike(item)}>
            <View style={[styles.railIconCircle, liked && styles.railLikedBg]}>
              <Ionicons
                name={liked ? 'heart' : 'heart-outline'}
                size={24}
                color={liked ? '#FB7185' : '#FFFFFF'}
              />
            </View>
            <Text style={styles.railLabel}>{liked ? 'Liked' : 'Like'}</Text>
          </Pressable>

          <Pressable style={styles.railBtn} onPress={() => onToggleBookmark(item)}>
            <View style={[styles.railIconCircle, bookmarked && styles.railBookmarkedBg]}>
              <Ionicons
                name={bookmarked ? 'bookmark' : 'bookmark-outline'}
                size={23}
                color={bookmarked ? '#FBBF24' : '#FFFFFF'}
              />
            </View>
            <Text style={styles.railLabel}>{bookmarked ? 'Saved' : 'Bookmark'}</Text>
          </Pressable>

          <Pressable style={styles.railBtn} onPress={() => onSaveToGallery(item)}>
            <View style={[styles.railIconCircle, savedAlbum ? styles.railAlbumBg : null]}>
              <Ionicons
                name={savedAlbum ? 'albums' : 'albums-outline'}
                size={22}
                color={savedAlbum ? '#34D399' : '#FFFFFF'}
              />
            </View>
            <Text style={styles.railLabel}>{savedAlbum ? 'In Album' : 'Gallery'}</Text>
          </Pressable>

          {onMoveToVault && (
            <Pressable style={styles.railBtn} onPress={() => onMoveToVault(item)}>
              <View style={styles.railIconCircle}>
                <Ionicons name="lock-closed-outline" size={21} color="#C4B5FD" />
              </View>
              <Text style={styles.railLabel}>Vault</Text>
            </Pressable>
          )}

          {showShare && (
            <Pressable style={styles.railBtn} onPress={() => onShare(item)}>
              <View style={styles.railIconCircle}>
                <Ionicons name="paper-plane-outline" size={22} color="#FFFFFF" />
              </View>
              <Text style={styles.railLabel}>Share</Text>
            </Pressable>
          )}

          {canUndo && (
            <Pressable style={styles.railBtn} onPress={onUndo}>
              <View style={[styles.railIconCircle, styles.railUndoBg]}>
                <Ionicons name="arrow-undo" size={21} color="#FFFFFF" />
              </View>
              <Text style={styles.railLabel}>Undo</Text>
            </Pressable>
          )}
        </View>

        {/* Bottom Metadata + Tactile Swipe Action Bar */}
        <View style={styles.bottomSection}>
          <View style={styles.metaTextBlock}>
            <Text style={styles.filename} numberOfLines={1}>
              {item.filename}
            </Text>
            <Text style={styles.subMeta} numberOfLines={1}>
              {item.mediaType === 'video' ? 'Video' : 'Photo'} • {item.width}×{item.height} •{' '}
              {formatRelativeDate(item.creationTime)}
            </Text>
            <Text style={styles.gestureHint} numberOfLines={1}>
              ↑↓ Scroll Reels • ← Swipe Delete • Swipe Keep →
            </Text>
          </View>

          <View style={styles.triageButtons}>
            <Pressable
              style={[styles.triageBtn, styles.deleteBtn]}
              onPress={triggerDelete}
            >
              <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
              <Text style={styles.triageBtnText}>Swipe Left • Delete</Text>
            </Pressable>

            <Pressable
              style={[styles.triageBtn, styles.keepBtn]}
              onPress={triggerKeep}
            >
              <Ionicons name="checkmark" size={22} color="#FFFFFF" />
              <Text style={styles.triageBtnText}>Keep</Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  inactiveVideoBadge: {
    position: 'absolute',
    top: '44%',
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stamp: {
    position: 'absolute',
    top: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 2.5,
  },
  deleteStamp: {
    right: 22,
    backgroundColor: 'rgba(244, 63, 94, 0.88)',
    borderColor: '#FDA4AF',
  },
  keepStamp: {
    left: 22,
    backgroundColor: 'rgba(16, 185, 129, 0.88)',
    borderColor: '#6EE7B7',
  },
  stampText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  heartBurst: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRightMeta: {
    position: 'absolute',
    top: 16,
    right: 14,
    flexDirection: 'row',
    gap: 6,
  },
  sizeBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  demoBadge: {
    backgroundColor: 'rgba(99, 102, 241, 0.82)',
  },
  sizeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionRail: {
    position: 'absolute',
    right: 12,
    bottom: 124,
    alignItems: 'center',
    gap: 14,
  },
  railBtn: {
    alignItems: 'center',
    gap: 3,
  },
  railIconCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railLikedBg: {
    backgroundColor: 'rgba(244, 63, 94, 0.28)',
    borderColor: 'rgba(251, 113, 133, 0.6)',
  },
  railBookmarkedBg: {
    backgroundColor: 'rgba(251, 191, 36, 0.26)',
    borderColor: 'rgba(251, 191, 36, 0.6)',
  },
  railAlbumBg: {
    backgroundColor: 'rgba(16, 185, 129, 0.28)',
    borderColor: 'rgba(52, 211, 153, 0.6)',
  },
  railUndoBg: {
    backgroundColor: 'rgba(99, 102, 241, 0.72)',
    borderColor: 'rgba(165, 180, 252, 0.65)',
  },
  railLabel: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowRadius: 4,
  },
  bottomSection: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    gap: 12,
  },
  metaTextBlock: {
    paddingRight: 68,
    gap: 3,
  },
  filename: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  subMeta: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '500',
  },
  gestureHint: {
    color: 'rgba(165, 180, 252, 0.92)',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  triageButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  triageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 46,
    borderRadius: 15,
  },
  deleteBtn: {
    flex: 1.4,
    backgroundColor: 'rgba(244, 63, 94, 0.9)',
  },
  keepBtn: {
    flex: 1,
    backgroundColor: 'rgba(16, 185, 129, 0.92)',
  },
  triageBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
