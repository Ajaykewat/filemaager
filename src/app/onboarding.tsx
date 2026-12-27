import React, { useEffect, useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface SlideItem {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  advantage: string;
}

const SLIDES: SlideItem[] = [
  {
    id: 'swipe',
    eyebrow: 'REELS-STYLE TRIAGE',
    title: 'Swipe Through Clutter in Seconds',
    description:
      'Browse photos, videos, and screenshots like Instagram Reels. Swipe left to queue clutter, swipe right to keep, and double-tap to like or bookmark favorites.',
    advantage: 'Unlike slow grid galleries, clean 100+ photos in under a minute.',
  },
  {
    id: 'bin',
    eyebrow: 'ZERO ACCIDENTAL DELETES',
    title: 'Safe Batch Review Bin',
    description:
      'Every left-swipe lands safely in your Review Bin first. Restore anything with one tap, then confirm deletion once to free gigabytes without repeated popups.',
    advantage: 'Unlike risky cleaners, you never lose a memory by mistake.',
  },
  {
    id: 'widget',
    eyebrow: 'ALL-IN-ONE FILE MANAGER',
    title: 'Folders, Junk Cleaner & Live Widget',
    description:
      'Explore DCIM, Downloads, Documents, APKs, and empty folders offline—plus pin a live Home-Screen Widget that reminds you before storage gets full.',
    advantage: 'Replaces separate gallery cleaners, folder apps, and storage monitors.',
  },
  {
    id: 'privacy',
    eyebrow: 'BUILT DIFFERENT',
    title: '100% Offline, Private & Zero Ads',
    description:
      'Everything runs locally on your phone with SQLite and native Android APIs. No cloud uploads, no fake RAM boosters, and no intrusive full-screen ads.',
    advantage: 'Play-Store-compliant design built purely to keep your phone fast.',
  },
];

/** Slide 1 Custom Illustration: Animated Mini Swipe Card + Instagram Action Rail */
function SwipeMockup() {
  const sway = useSharedValue(0);

  useEffect(() => {
    sway.value = withRepeat(
      withSequence(
        withTiming(-24, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        withTiming(24, { duration: 1400, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      false
    );
  }, [sway]);

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: sway.value },
      { rotate: `${interpolate(sway.value, [-24, 0, 24], [-6, 0, 6])}deg` },
    ],
  }));

  const deleteBadgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sway.value, [-24, -4, 0], [1, 0.2, 0]),
  }));

  const keepBadgeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sway.value, [0, 4, 24], [0, 0.2, 1]),
  }));

  return (
    <View style={mockStyles.stage}>
      {/* Background stacked card */}
      <View style={mockStyles.backCard} />

      <Animated.View style={[mockStyles.swipeCard, cardStyle]}>
        <LinearGradient
          colors={['#312E81', '#6D28D9', '#BE185D']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Animated DELETE / KEEP stamps */}
        <Animated.View style={[mockStyles.stamp, mockStyles.deleteStamp, deleteBadgeStyle]}>
          <Ionicons name="trash" size={12} color="#FFF" />
          <Text style={mockStyles.stampText}>DELETE</Text>
        </Animated.View>

        <Animated.View style={[mockStyles.stamp, mockStyles.keepStamp, keepBadgeStyle]}>
          <Ionicons name="checkmark-circle" size={12} color="#FFF" />
          <Text style={mockStyles.stampText}>KEEP</Text>
        </Animated.View>

        {/* Center photo icon */}
        <View style={mockStyles.photoIconWrap}>
          <Ionicons name="image" size={44} color="rgba(255,255,255,0.88)" />
          <Text style={mockStyles.photoSizeTag}>IMG_4021.jpg • 4.8 MB</Text>
        </View>

        {/* Floating Instagram-style rail */}
        <View style={mockStyles.miniRail}>
          <View style={mockStyles.miniRailDot}>
            <Ionicons name="heart" size={14} color="#FB7185" />
          </View>
          <View style={mockStyles.miniRailDot}>
            <Ionicons name="bookmark" size={13} color="#FBBF24" />
          </View>
          <View style={mockStyles.miniRailDot}>
            <Ionicons name="albums" size={13} color="#34D399" />
          </View>
        </View>

        {/* Bottom hint pills */}
        <View style={mockStyles.cardFooter}>
          <View style={[mockStyles.miniAction, { backgroundColor: 'rgba(244,63,94,0.88)' }]}>
            <Ionicons name="arrow-back" size={12} color="#FFF" />
            <Text style={mockStyles.miniActionText}>Delete</Text>
          </View>
          <View style={[mockStyles.miniAction, { backgroundColor: 'rgba(16,185,129,0.9)' }]}>
            <Text style={mockStyles.miniActionText}>Keep</Text>
            <Ionicons name="arrow-forward" size={12} color="#FFF" />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** Slide 2 Custom Illustration: Safe Batch Review Bin Mockup */
function ReviewBinMockup() {
  const pulse = useSharedValue(1);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.04, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [pulse]);

  const ctaStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const rows = [
    { name: 'ScreenRec_1080p.mp4', size: '64.2 MB', icon: 'videocam' as const, color: '#EC4899' },
    { name: 'Screenshot_Bill.png', size: '2.1 MB', icon: 'image' as const, color: '#6366F1' },
    { name: 'Old_Installer.apk', size: '48.5 MB', icon: 'cube' as const, color: '#F59E0B' },
  ];

  return (
    <View style={mockStyles.stage}>
      <View style={mockStyles.panelCard}>
        <View style={mockStyles.panelHeader}>
          <Text style={mockStyles.panelTitle}>Batch Review Bin</Text>
          <View style={mockStyles.undoBadge}>
            <Ionicons name="arrow-undo" size={11} color="#A5B4FC" />
            <Text style={mockStyles.undoBadgeText}>100% Undoable</Text>
          </View>
        </View>

        {rows.map((r) => (
          <View key={r.name} style={mockStyles.binRow}>
            <View style={[mockStyles.binIcon, { backgroundColor: `${r.color}25` }]}>
              <Ionicons name={r.icon} size={15} color={r.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={mockStyles.binName} numberOfLines={1}>
                {r.name}
              </Text>
              <Text style={mockStyles.binSize}>{r.size}</Text>
            </View>
            <View style={mockStyles.keepChip}>
              <Text style={mockStyles.keepChipText}>Keep</Text>
            </View>
          </View>
        ))}

        <Animated.View style={[mockStyles.batchCta, ctaStyle]}>
          <Ionicons name="trash" size={14} color="#FFF" />
          <Text style={mockStyles.batchCtaText}>Confirm Once • Free 114.8 MB</Text>
        </Animated.View>
      </View>
    </View>
  );
}

/** Slide 3 Custom Illustration: Home-Screen Widget + Folder Explorer Mockup */
function WidgetMockup() {
  return (
    <View style={mockStyles.stage}>
      <View style={mockStyles.panelCard}>
        <View style={mockStyles.panelHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Image
              source={require('../../assets/logo-badge.png')}
              style={{ width: 20, height: 20, borderRadius: 5 }}
            />
            <Text style={mockStyles.panelTitle}>SwipeVault Widget</Text>
          </View>
          <View style={[mockStyles.undoBadge, { backgroundColor: 'rgba(16,185,129,0.2)' }]}>
            <Text style={[mockStyles.undoBadgeText, { color: '#34D399' }]}>LIVE</Text>
          </View>
        </View>

        <Text style={mockStyles.widgetFreeBig}>42.6 GB free</Text>
        <Text style={mockStyles.binSize}>85.4 GB used of 128 GB (67%)</Text>

        <View style={mockStyles.mockBarTrack}>
          <LinearGradient
            colors={['#6366F1', '#EC4899']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[mockStyles.mockBarFill, { width: '67%' }]}
          />
        </View>

        <View style={mockStyles.folderChipsRow}>
          {['DCIM', 'Downloads', 'APKs', 'Empty'].map((f) => (
            <View key={f} style={mockStyles.folderChip}>
              <Ionicons name="folder" size={11} color="#F59E0B" />
              <Text style={mockStyles.folderChipText}>{f}</Text>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <View style={[mockStyles.widgetMiniBtn, { backgroundColor: '#6366F1' }]}>
            <Text style={mockStyles.widgetMiniBtnText}>Swipe Clean</Text>
          </View>
          <View style={[mockStyles.widgetMiniBtn, { backgroundColor: '#1E293B' }]}>
            <Text style={mockStyles.widgetMiniBtnText}>Clear Junk</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** Slide 4 Custom Illustration: SwipeVault vs Typical Cleaner Apps Comparison */
function ComparisonMockup() {
  const rows = [
    { label: '100% Offline & On-Device', sv: true, other: false },
    { label: 'Zero Full-Screen Ads', sv: true, other: false },
    { label: 'Reels-Style Swipe + Undo Bin', sv: true, other: false },
    { label: 'Home Widget + Full Folders', sv: true, other: false },
  ];

  return (
    <View style={mockStyles.stage}>
      <View style={mockStyles.panelCard}>
        <View style={mockStyles.compareHead}>
          <Text style={[mockStyles.compareColLabel, { flex: 1.8, textAlign: 'left' }]}>
            Why SwipeVault?
          </Text>
          <Text style={[mockStyles.compareColLabel, { color: '#A5B4FC' }]}>SwipeVault</Text>
          <Text style={[mockStyles.compareColLabel, { color: '#64748B' }]}>Others</Text>
        </View>

        {rows.map((r) => (
          <View key={r.label} style={mockStyles.compareRow}>
            <Text style={mockStyles.compareFeature}>{r.label}</Text>
            <View style={mockStyles.compareMark}>
              <Ionicons name="checkmark-circle" size={18} color="#34D399" />
            </View>
            <View style={mockStyles.compareMark}>
              <Ionicons name="close-circle" size={18} color="#64748B" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function OnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const updateSetting = useAppStore((s) => s.updateSetting);

  const listRef = useRef<FlatList<SlideItem>>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const finishOnboarding = async () => {
    await updateSetting('hasCompletedOnboarding', true);
    router.replace('/(tabs)');
  };

  const handleNext = () => {
    if (activeIndex < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: activeIndex + 1, animated: true });
      setActiveIndex(activeIndex + 1);
    } else {
      finishOnboarding();
    }
  };

  const renderIllustration = (id: string) => {
    switch (id) {
      case 'swipe':
        return <SwipeMockup />;
      case 'bin':
        return <ReviewBinMockup />;
      case 'widget':
        return <WidgetMockup />;
      default:
        return <ComparisonMockup />;
    }
  };

  const isLast = activeIndex === SLIDES.length - 1;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <GlassBackdrop />
      {/* Top Bar: Brand + Skip */}
      <View style={styles.topBar}>
        <View style={styles.topBrand}>
          <Image
            source={require('../../assets/logo-badge.png')}
            style={styles.topLogo}
            contentFit="cover"
          />
          <Text style={[styles.topBrandText, { color: theme.text }]}>SwipeVault</Text>
        </View>

        {!isLast && (
          <Pressable style={styles.skipBtn} onPress={finishOnboarding} hitSlop={10}>
            <Text style={[styles.skipText, { color: theme.textMuted }]}>Skip</Text>
          </Pressable>
        )}
      </View>

      {/* Paged Slides */}
      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(item) => item.id}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setActiveIndex(Math.min(Math.max(idx, 0), SLIDES.length - 1));
        }}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
            {renderIllustration(item.id)}

            <View style={styles.textBlock}>
              <Text style={[styles.eyebrow, { color: theme.primary }]}>{item.eyebrow}</Text>
              <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>
              <Text style={[styles.description, { color: theme.textSecondary }]}>
                {item.description}
              </Text>

              <View
                style={[
                  styles.advantagePill,
                  { backgroundColor: theme.primarySoft, borderColor: theme.border },
                ]}
              >
                <Ionicons name="sparkles" size={15} color={theme.primary} />
                <Text style={[styles.advantageText, { color: theme.text }]}>
                  {item.advantage}
                </Text>
              </View>
            </View>
          </View>
        )}
      />

      {/* Bottom Controls: Pagination Dots + CTA */}
      <View style={styles.footer}>
        <View style={styles.dotsRow}>
          {SLIDES.map((s, idx) => {
            const active = idx === activeIndex;
            return (
              <View
                key={s.id}
                style={[
                  styles.dot,
                  {
                    width: active ? 26 : 8,
                    backgroundColor: active ? theme.primary : theme.surfaceMuted,
                  },
                ]}
              />
            );
          })}
        </View>

        <Pressable
          style={[styles.ctaBtn, { backgroundColor: theme.primary }]}
          onPress={handleNext}
        >
          <Text style={styles.ctaText}>{isLast ? 'Start Cleaning' : 'Continue'}</Text>
          <Ionicons
            name={isLast ? 'rocket-outline' : 'arrow-forward'}
            size={18}
            color="#FFFFFF"
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  topBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topLogo: {
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  topBrandText: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
  },
  slide: {
    flex: 1,
    paddingHorizontal: 22,
    justifyContent: 'center',
    gap: 20,
  },
  textBlock: {
    gap: 10,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
    lineHeight: 32,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '500',
  },
  advantagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 4,
  },
  advantageText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 12,
    gap: 16,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dot: {
    height: 8,
    borderRadius: 999,
  },
  ctaBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});

const mockStyles = StyleSheet.create({
  stage: {
    height: 270,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCard: {
    position: 'absolute',
    width: 215,
    height: 240,
    borderRadius: 24,
    backgroundColor: '#1E293B',
    transform: [{ scale: 0.92 }, { translateY: 12 }],
    opacity: 0.6,
  },
  swipeCard: {
    width: 225,
    height: 252,
    borderRadius: 24,
    overflow: 'hidden',
    padding: 14,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    elevation: 10,
  },
  stamp: {
    position: 'absolute',
    top: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  deleteStamp: {
    right: 12,
    backgroundColor: 'rgba(244,63,94,0.9)',
    borderColor: '#FDA4AF',
  },
  keepStamp: {
    left: 12,
    backgroundColor: 'rgba(16,185,129,0.9)',
    borderColor: '#6EE7B7',
  },
  stampText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '900',
  },
  photoIconWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
  },
  photoSizeTag: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.35)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  miniRail: {
    position: 'absolute',
    right: 10,
    bottom: 54,
    gap: 7,
  },
  miniRailDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(15,23,42,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    gap: 8,
  },
  miniAction: {
    flex: 1,
    height: 30,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  miniActionText: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '800',
  },
  panelCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#0F172A',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
    gap: 10,
    elevation: 8,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  undoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E1B4B',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  undoBadgeText: {
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '800',
  },
  binRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#162033',
    padding: 8,
    borderRadius: 12,
  },
  binIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  binName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  binSize: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  keepChip: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  keepChipText: {
    color: '#E2E8F0',
    fontSize: 10,
    fontWeight: '800',
  },
  batchCta: {
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F43F5E',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  batchCtaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  widgetFreeBig: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  mockBarTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
  },
  mockBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  folderChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  folderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#162033',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  folderChipText: {
    color: '#CBD5E1',
    fontSize: 10,
    fontWeight: '700',
  },
  widgetMiniBtn: {
    flex: 1,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetMiniBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  compareHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  compareColLabel: {
    flex: 1,
    textAlign: 'center',
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '800',
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  compareFeature: {
    flex: 1.8,
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  compareMark: {
    flex: 1,
    alignItems: 'center',
  },
});
