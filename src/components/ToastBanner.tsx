import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useAppStore } from '@/store/useAppStore';

export function ToastBanner() {
  const toastMessage = useAppStore((s) => s.toastMessage);
  const insets = useSafeAreaInsets();
  if (!toastMessage) return null;

  return (
    <View style={[styles.wrapper, { bottom: 76 + Math.max(insets.bottom, 8) }]} pointerEvents="none">
      <Animated.View
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(180)}
        style={styles.pill}
      >
        <Text style={styles.text}>{toastMessage}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 92,
    alignItems: 'center',
    zIndex: 99,
  },
  pill: {
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.28)',
    elevation: 8,
  },
  text: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
});
