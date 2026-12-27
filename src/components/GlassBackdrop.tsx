import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/theme/colors';

/**
 * Ambient luminous gradient backdrop with soft floating color orbs so frosted
 * glass cards and floating glass navigation bars have rich depth on every screen.
 */
export function GlassBackdrop() {
  const theme = useTheme();

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient
        colors={theme.backdropGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.orbTopLeft, { backgroundColor: theme.orbPrimary }]} />
      <View style={[styles.orbTopRight, { backgroundColor: theme.orbSecondary }]} />
      <View style={[styles.orbBottom, { backgroundColor: theme.orbAccent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  orbTopLeft: {
    position: 'absolute',
    top: -80,
    left: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
  },
  orbTopRight: {
    position: 'absolute',
    top: 140,
    right: -95,
    width: 240,
    height: 240,
    borderRadius: 120,
  },
  orbBottom: {
    position: 'absolute',
    bottom: -70,
    left: 40,
    width: 280,
    height: 280,
    borderRadius: 140,
  },
});
