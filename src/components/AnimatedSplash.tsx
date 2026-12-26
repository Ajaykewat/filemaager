import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

interface AnimatedSplashProps {
  appReady: boolean;
  onFinish: () => void;
}

export function AnimatedSplash({ appReady, onFinish }: AnimatedSplashProps) {
  const containerOpacity = useSharedValue(1);
  const containerScale = useSharedValue(1);

  const logoScale = useSharedValue(0.62);
  const logoOpacity = useSharedValue(0);
  const logoTranslateY = useSharedValue(18);

  const haloScale = useSharedValue(0.8);
  const haloOpacity = useSharedValue(0);

  const titleOpacity = useSharedValue(0);
  const titleTranslateY = useSharedValue(16);

  const subtitleOpacity = useSharedValue(0);
  const progressWidth = useSharedValue(0);

  useEffect(() => {
    logoOpacity.value = withTiming(1, { duration: 420 });
    logoScale.value = withSpring(1, { damping: 12, stiffness: 150 });
    logoTranslateY.value = withSpring(0, { damping: 14, stiffness: 140 });

    haloOpacity.value = withDelay(
      120,
      withRepeat(
        withSequence(
          withTiming(0.65, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.22, { duration: 750, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      )
    );
    haloScale.value = withDelay(
      120,
      withRepeat(
        withSequence(
          withTiming(1.18, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(0.96, { duration: 750, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      )
    );

    titleOpacity.value = withDelay(260, withTiming(1, { duration: 420 }));
    titleTranslateY.value = withDelay(260, withSpring(0, { damping: 16, stiffness: 140 }));
    subtitleOpacity.value = withDelay(440, withTiming(1, { duration: 420 }));
    progressWidth.value = withDelay(
      240,
      withTiming(100, { duration: 1200, easing: Easing.out(Easing.cubic) })
    );
  }, [
    haloOpacity,
    haloScale,
    logoOpacity,
    logoScale,
    logoTranslateY,
    progressWidth,
    subtitleOpacity,
    titleOpacity,
    titleTranslateY,
  ]);

  useEffect(() => {
    if (!appReady) return;
    const timer = setTimeout(() => {
      containerScale.value = withTiming(1.06, { duration: 340, easing: Easing.in(Easing.ease) });
      containerOpacity.value = withTiming(0, { duration: 340 }, (finished) => {
        if (finished) {
          scheduleOnRN(onFinish);
        }
      });
    }, 1550);

    return () => clearTimeout(timer);
  }, [appReady, containerOpacity, containerScale, onFinish]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
    transform: [{ scale: containerScale.value }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }, { translateY: logoTranslateY.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }],
  }));

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleOpacity.value,
    transform: [{ translateY: titleTranslateY.value }],
  }));

  const subtitleStyle = useAnimatedStyle(() => ({
    opacity: subtitleOpacity.value,
  }));

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value}%`,
  }));

  return (
    <Animated.View style={[styles.overlay, containerStyle]}>
      <LinearGradient
        colors={['#090D16', '#131836', '#090D16']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.centerBlock}>
        <View style={styles.logoStage}>
          <Animated.View style={[styles.outerHalo, haloStyle]} />
          <Animated.View style={[styles.logoWrapper, logoStyle]}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logo}
              contentFit="cover"
            />
          </Animated.View>
        </View>

        <Animated.Text style={[styles.title, titleStyle]}>SwipeVault</Animated.Text>
        <Animated.Text style={[styles.subtitle, subtitleStyle]}>
          Swipe Clean • Stay Fast • 100% Offline
        </Animated.Text>
      </View>

      <View style={styles.bottomBar}>
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFillWrap, progressStyle]}>
            <LinearGradient
              colors={['#6366F1', '#8B5CF6', '#EC4899']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
        <Text style={styles.footerNote}>Private On-Device File & Media Manager</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 64,
    paddingHorizontal: 32,
  },
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoStage: {
    width: 170,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
  },
  outerHalo: {
    position: 'absolute',
    width: 164,
    height: 164,
    borderRadius: 48,
    backgroundColor: 'rgba(99, 102, 241, 0.35)',
  },
  logoWrapper: {
    width: 124,
    height: 124,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(165, 180, 252, 0.45)',
    elevation: 16,
    shadowColor: '#6366F1',
    shadowOpacity: 0.55,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  title: {
    color: '#F8FAFC',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  subtitle: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 8,
  },
  bottomBar: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  progressTrack: {
    width: 180,
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(148, 163, 184, 0.2)',
    overflow: 'hidden',
  },
  progressFillWrap: {
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  footerNote: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
});
