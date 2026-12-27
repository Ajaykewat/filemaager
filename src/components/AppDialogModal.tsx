import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassCard } from '@/components/GlassCard';

export type AppDialogTone = 'primary' | 'danger' | 'warning' | 'success';

export interface AppDialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<void>;
}

export interface AppDialogConfig {
  title: string;
  message: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: AppDialogTone;
  buttons?: AppDialogButton[];
}

/**
 * Global in-tree Frosted-Glass confirmation/alert modal that replaces all native Alert.alert
 * popups across SwipeVault. Lives inside the root view tree so it matches the app theme
 * and is captured automatically by Shake-to-Report screenshots.
 */
export function AppDialogModal() {
  const theme = useTheme();
  const dialog = useAppStore((s) => s.activeDialog);
  const hideDialog = useAppStore((s) => s.hideDialog);
  const [runningIdx, setRunningIdx] = useState<number | null>(null);

  if (!dialog) return null;

  const tone = dialog.tone ?? 'primary';
  const accentColor =
    tone === 'danger'
      ? theme.danger
      : tone === 'warning'
        ? theme.warning
        : tone === 'success'
          ? theme.success
          : theme.primary;
  const haloBg =
    tone === 'danger'
      ? theme.dangerSoft
      : tone === 'warning'
        ? theme.warningSoft
        : tone === 'success'
          ? theme.successSoft
          : theme.primarySoft;

  const iconName: keyof typeof Ionicons.glyphMap =
    dialog.icon ??
    (tone === 'danger'
      ? 'trash'
      : tone === 'warning'
        ? 'warning'
        : tone === 'success'
          ? 'checkmark-circle'
          : 'sparkles');

  const buttons: AppDialogButton[] =
    dialog.buttons && dialog.buttons.length > 0 ? dialog.buttons : [{ text: 'OK' }];

  const handlePress = async (btn: AppDialogButton, idx: number) => {
    if (runningIdx !== null) return;
    if (!btn.onPress) {
      hideDialog();
      return;
    }
    try {
      setRunningIdx(idx);
      await btn.onPress();
    } finally {
      setRunningIdx(null);
      hideDialog();
    }
  };

  return (
    <View style={styles.backdrop}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (runningIdx === null) hideDialog();
        }}
      />
      <GlassCard
        strong
        borderRadius={26}
        style={styles.cardWrap}
        contentStyle={styles.card}
      >
        <View style={[styles.iconHalo, { backgroundColor: haloBg }]}>
          <Ionicons name={iconName} size={26} color={accentColor} />
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{dialog.title}</Text>
        <Text style={[styles.message, { color: theme.textSecondary }]}>
          {dialog.message}
        </Text>

        <View
          style={[
            styles.btnRow,
            buttons.length > 2 && styles.btnCol,
          ]}
        >
          {buttons.map((btn, idx) => {
            const isDestructive = btn.style === 'destructive';
            const isCancel = btn.style === 'cancel';
            const isPrimary = !isCancel && !isDestructive;
            const bg = isDestructive
              ? theme.danger
              : isPrimary
                ? accentColor
                : theme.surfaceElevated;
            const textColor = isCancel ? theme.text : '#FFFFFF';
            const isBusy = runningIdx === idx;

            return (
              <Pressable
                key={`${btn.text}-${idx}`}
                disabled={runningIdx !== null}
                onPress={() => handlePress(btn, idx)}
                style={[
                  styles.btn,
                  buttons.length <= 2 && styles.btnFlex,
                  {
                    backgroundColor: bg,
                    borderColor: isCancel ? theme.border : 'transparent',
                    borderWidth: isCancel ? 1 : 0,
                    opacity: runningIdx !== null && !isBusy ? 0.55 : 1,
                  },
                ]}
              >
                {isBusy ? (
                  <ActivityIndicator size="small" color={textColor} />
                ) : (
                  <Text style={[styles.btnText, { color: textColor }]} numberOfLines={1}>
                    {btn.text}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </GlassCard>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 100,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 348,
  },
  card: {
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  iconHalo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  message: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 8,
  },
  btnCol: {
    flexDirection: 'column',
  },
  btn: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFlex: {
    flex: 1,
  },
  btnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
