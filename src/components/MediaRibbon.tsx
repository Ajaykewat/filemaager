import React, { useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { GlassCard } from '@/components/GlassCard';
import { useTheme } from '@/theme/colors';
import type { MediaFlags, SwipeMediaItem } from '@/types/media';

interface MediaRibbonProps {
  items: SwipeMediaItem[];
  activeIndex: number;
  flags: Record<string, MediaFlags>;
  sourceLabel: string;
  onSelectIndex: (index: number) => void;
}

const THUMB_WIDTH = 50;
const THUMB_GAP = 7;

export const MediaRibbon = React.memo(function MediaRibbon({
  items,
  activeIndex,
  flags,
  sourceLabel,
  onSelectIndex,
}: MediaRibbonProps) {
  const theme = useTheme();
  const listRef = useRef<FlatList<SwipeMediaItem>>(null);

  useEffect(() => {
    if (items.length === 0) return;
    const clamped = Math.min(Math.max(activeIndex, 0), items.length - 1);
    try {
      listRef.current?.scrollToIndex({
        index: clamped,
        animated: true,
        viewPosition: 0.5,
      });
    } catch {
      // ignore if list hasn't finished measuring
    }
  }, [activeIndex, items.length]);

  if (items.length === 0) return null;

  return (
    <GlassCard borderRadius={18} intensity={30} style={styles.shell} contentStyle={styles.inner}>
      <View style={styles.ribbonHeader}>
        <View style={styles.ribbonLabelRow}>
          <Ionicons name="film-outline" size={12} color={theme.primary} />
          <Text style={[styles.ribbonTitle, { color: theme.textSecondary }]} numberOfLines={1}>
            {sourceLabel}
          </Text>
        </View>
        <Text style={[styles.ribbonCounter, { color: theme.textMuted }]}>
          {Math.min(activeIndex + 1, items.length)} / {items.length} • Scroll & tap any item
        </Text>
      </View>

      <FlatList
        ref={listRef}
        data={items}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        windowSize={5}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        getItemLayout={(_, index) => ({
          length: THUMB_WIDTH + THUMB_GAP,
          offset: (THUMB_WIDTH + THUMB_GAP) * index,
          index,
        })}
        onScrollToIndexFailed={() => {}}
        renderItem={({ item, index }) => {
          const isSelected = index === activeIndex;
          const itemFlags = flags[item.id];
          return (
            <Pressable
              onPress={() => onSelectIndex(index)}
              style={[
                styles.thumbWrap,
                {
                  borderColor: isSelected ? theme.primary : 'rgba(255,255,255,0.14)',
                  borderWidth: isSelected ? 2.2 : 1,
                  transform: [{ scale: isSelected ? 1.07 : 0.94 }],
                  opacity: isSelected ? 1 : 0.72,
                },
              ]}
            >
              <Image
                source={{ uri: item.uri }}
                recyclingKey={item.id}
                style={styles.thumbImg}
                contentFit="cover"
                allowDownscaling
                decodeFormat="rgb"
                cachePolicy="disk"
              />

              {item.mediaType === 'video' && (
                <View style={styles.videoBadge}>
                  <Ionicons name="play" size={9} color="#FFFFFF" />
                </View>
              )}

              {(itemFlags?.liked || itemFlags?.bookmarked) && (
                <View style={styles.flagDots}>
                  {itemFlags.liked && <View style={[styles.dot, { backgroundColor: '#FB7185' }]} />}
                  {itemFlags.bookmarked && (
                    <View style={[styles.dot, { backgroundColor: '#FBBF24' }]} />
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
      />
    </GlassCard>
  );
});

const styles = StyleSheet.create({
  shell: {
    marginTop: 6,
    marginBottom: 2,
  },
  inner: {
    paddingVertical: 8,
    gap: 6,
  },
  ribbonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    gap: 8,
  },
  ribbonLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  ribbonTitle: {
    fontSize: 11,
    fontWeight: '800',
  },
  ribbonCounter: {
    fontSize: 10,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 10,
    gap: THUMB_GAP,
    alignItems: 'center',
  },
  thumbWrap: {
    width: THUMB_WIDTH,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flagDots: {
    position: 'absolute',
    top: 3,
    left: 3,
    flexDirection: 'row',
    gap: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
