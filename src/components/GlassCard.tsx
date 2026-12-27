import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/theme/colors';

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  intensity?: number;
  strong?: boolean;
  borderRadius?: number;
}

/**
 * Frosted glass container with native iOS blur, hardware-accelerated Android glass sheen,
 * translucent tint, and subtle specular edge.
 */
export function GlassCard({
  children,
  style,
  contentStyle,
  intensity = 34,
  strong = false,
  borderRadius = 22,
}: GlassCardProps) {
  const theme = useTheme();
  const isDark = theme.blurTint === 'dark';

  return (
    <View
      style={[
        styles.outer,
        {
          borderRadius,
          borderColor: theme.glassBorder,
          backgroundColor: strong ? theme.glassFillStrong : theme.glassFill,
        },
        style,
      ]}
    >
      {Platform.OS === 'ios' ? (
        <BlurView
          intensity={intensity}
          tint={theme.blurTint}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <LinearGradient
          colors={
            isDark
              ? ['rgba(255,255,255,0.09)', 'rgba(255,255,255,0.02)', 'rgba(124,92,255,0.05)']
              : ['rgba(255,255,255,0.68)', 'rgba(255,255,255,0.28)', 'rgba(99,102,241,0.06)']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}
      <View
        style={[
          styles.innerHighlight,
          { borderRadius, borderTopColor: theme.glassHighlight },
        ]}
        pointerEvents="none"
      />
      <View style={contentStyle}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    overflow: 'hidden',
    borderWidth: 1,
  },
  innerHighlight: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderTopWidth: 1,
  },
});
