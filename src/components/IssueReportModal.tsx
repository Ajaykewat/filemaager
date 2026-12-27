import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { addDiagnosticLog, getDiagnosticLogs } from '@/services/diagnosticLogger';
import {
  submitUserIssueReport,
  subscribeIssueReportTrigger,
  type IssueCategory,
} from '@/services/issueReportService';

const CATEGORIES: { id: IssueCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'ui_glitch', label: 'UI Glitch', icon: 'color-wand-outline' },
  { id: 'media_swipe', label: 'Swipe / Media', icon: 'images-outline' },
  { id: 'folders', label: 'Folders', icon: 'folder-outline' },
  { id: 'widget', label: 'Widget', icon: 'apps-outline' },
  { id: 'crash_freeze', label: 'Lag / Freeze', icon: 'flash-outline' },
  { id: 'other', label: 'Other', icon: 'chatbubble-ellipses-outline' },
];

const SHAKE_G_THRESHOLD = 2.35;
const SHAKE_WINDOW_MS = 750;
const SHAKE_COOLDOWN_MS = 4500;

interface IssueReportModalProps {
  captureTargetRef: React.RefObject<React.ComponentRef<typeof View> | null>;
  currentRoute: string;
}

export function IssueReportModal({ captureTargetRef, currentRoute }: IssueReportModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const adminUnlocked = useAppStore((s) => s.adminUnlocked);
  const shakeEnabled = useAppStore((s) => s.settings.shakeToReportEnabled);
  const hapticsEnabled = useAppStore((s) => s.settings.hapticsEnabled);
  const storageStats = useAppStore((s) => s.storageStats);
  const showToast = useAppStore((s) => s.showToast);

  const [visible, setVisible] = useState(false);
  const [category, setCategory] = useState<IssueCategory>('ui_glitch');
  const [comment, setComment] = useState('');
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [includeScreenshot, setIncludeScreenshot] = useState(true);
  const [capturedLogs, setCapturedLogs] = useState<string[]>([]);
  const [capturedRoute, setCapturedRoute] = useState('/');
  const [showLogsPreview, setShowLogsPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const visibleRef = useRef(false);
  const capturingRef = useRef(false);
  const lastPeakAtRef = useRef(0);
  const lastTriggerAtRef = useRef(0);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  const captureAndOpen = useCallback(
    async (source: 'shake' | 'manual') => {
      if (!adminUnlocked || visibleRef.current || capturingRef.current) return;
      capturingRef.current = true;
      lastTriggerAtRef.current = Date.now();

      try {
        if (hapticsEnabled && Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        }

        const routeSnap = currentRoute || '/';
        addDiagnosticLog('INFO', `Issue reporter opened via ${source} on ${routeSnap}`);
        const logsSnap = getDiagnosticLogs();

        let capturedDataUri: string | null = null;
        if (Platform.OS !== 'web' && captureTargetRef.current) {
          try {
            const viewShot = await import('react-native-view-shot');
            capturedDataUri = await viewShot.captureRef(
              captureTargetRef as Parameters<typeof viewShot.captureRef>[0],
              {
                format: 'jpg',
                quality: 0.38,
                width: 480,
                result: 'data-uri',
              }
            );
          } catch {
            capturedDataUri = null;
          }
        }

        setCapturedRoute(routeSnap);
        setCapturedLogs(logsSnap);
        setScreenshotUri(capturedDataUri);
        setIncludeScreenshot(Boolean(capturedDataUri));
        setShowLogsPreview(false);
        setVisible(true);
      } finally {
        capturingRef.current = false;
      }
    },
    [adminUnlocked, captureTargetRef, currentRoute, hapticsEnabled]
  );

  // Subscribe to manual "Report an Issue" trigger from Settings/Widget tab
  useEffect(() => {
    return subscribeIssueReportTrigger(() => {
      if (!adminUnlocked) return;
      captureAndOpen('manual').catch(() => {});
    });
  }, [adminUnlocked, captureAndOpen]);

  // Listen to device shake via Accelerometer ONLY when Admin Access is unlocked & shake enabled
  useEffect(() => {
    if (!adminUnlocked || !shakeEnabled || Platform.OS === 'web') return;

    let sub: { remove: () => void } | null = null;
    let mounted = true;

    const startListening = async () => {
      try {
        const sensors = await import('expo-sensors');
        const Accelerometer = sensors.Accelerometer;
        if (!Accelerometer) return;
        const available = await Accelerometer.isAvailableAsync();
        if (!available || !mounted) return;
        Accelerometer.setUpdateInterval(120);
        sub = Accelerometer.addListener(({ x, y, z }) => {
          if (visibleRef.current || capturingRef.current) return;
          const now = Date.now();
          if (now - lastTriggerAtRef.current < SHAKE_COOLDOWN_MS) return;

          const gForce = Math.sqrt(x * x + y * y + z * z);
          if (gForce >= SHAKE_G_THRESHOLD) {
            if (now - lastPeakAtRef.current <= SHAKE_WINDOW_MS) {
              lastPeakAtRef.current = 0;
              captureAndOpen('shake').catch(() => {});
            } else {
              lastPeakAtRef.current = now;
            }
          }
        });
      } catch {
        // Sensor native module unavailable in older APK or emulator — manual Report Issue still works
      }
    };

    const stopListening = () => {
      sub?.remove();
      sub = null;
    };

    if (AppState.currentState === 'active') {
      startListening().catch(() => {});
    }

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (!sub) startListening().catch(() => {});
      } else {
        stopListening();
      }
    });

    return () => {
      mounted = false;
      stopListening();
      appSub.remove();
    };
  }, [adminUnlocked, captureAndOpen, shakeEnabled]);

  const handleClose = () => {
    if (submitting) return;
    setVisible(false);
    setComment('');
  };

  const handleSubmit = async () => {
    if (!adminUnlocked) {
      setVisible(false);
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length < 3) {
      showToast('Please enter a short description of the issue');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitUserIssueReport({
        category,
        comment: trimmed,
        screenRoute: capturedRoute,
        screenshotDataUri: screenshotUri,
        includeScreenshot,
        logs: capturedLogs,
        storageFreeBytes: storageStats?.freeBytes ?? 0,
        storageUsedPercent: storageStats?.usedPercent ?? 0,
      });

      setVisible(false);
      setComment('');

      if (res.firestoreSaved) {
        showToast('Report sent with screenshot & logs — thank you!');
      } else if (res.crashlyticsSaved || res.observeSaved) {
        showToast('Report & logs sent!');
      } else {
        showToast(res.errorHint || 'Could not send right now — please check internet connection');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View
        style={[
          styles.fullRoot,
          {
            backgroundColor: theme.background,
            paddingTop: Math.max(insets.top, 12),
            paddingBottom: Math.max(insets.bottom, 16),
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
        ]}
      >
        <GlassBackdrop />

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.flex}
        >
          {/* Sticky Safe-Area Header */}
          <View style={[styles.header, { borderBottomColor: theme.glassBorder }]}>
            <Pressable
              onPress={handleClose}
              style={[
                styles.closeBtn,
                { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
              ]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: theme.text }]}>Report an Issue</Text>
              <Text style={[styles.headerSub, { color: theme.textMuted }]} numberOfLines={1}>
                Screen: {capturedRoute} • {capturedLogs.length} logs ready
              </Text>
            </View>

            <View style={[styles.badgeIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="bug-outline" size={18} color={theme.primary} />
            </View>
          </View>

          {/* Full-Height Scrollable Form */}
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Internal Screenshot Preview + Privacy Toggle */}
            {screenshotUri && (
              <GlassCard contentStyle={styles.shotCard}>
                <Image
                  source={{ uri: screenshotUri }}
                  style={[styles.shotThumb, !includeScreenshot && { opacity: 0.25 }]}
                  contentFit="cover"
                />
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={[styles.shotTitle, { color: theme.text }]}>
                    Captured Screenshot
                  </Text>
                  <Text style={[styles.shotHint, { color: theme.textSecondary }]}>
                    Automatically captured at the moment you shook your phone so we can inspect
                    the exact UI state.
                  </Text>
                  <View style={styles.shotSwitchRow}>
                    <Text style={[styles.shotSwitchLabel, { color: theme.text }]}>
                      Include screenshot
                    </Text>
                    <Switch
                      value={includeScreenshot}
                      onValueChange={setIncludeScreenshot}
                      trackColor={{ false: theme.surfaceMuted, true: theme.primary }}
                    />
                  </View>
                </View>
              </GlassCard>
            )}

            {/* Category Selector */}
            <GlassCard contentStyle={styles.sectionCard}>
              <Text style={[styles.fieldLabel, { color: theme.text }]}>What kind of issue?</Text>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategory(cat.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceElevated,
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
                          styles.chipText,
                          { color: active ? '#FFFFFF' : theme.textSecondary },
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </GlassCard>

            {/* Reason / Comment */}
            <GlassCard contentStyle={styles.sectionCard}>
              <Text style={[styles.fieldLabel, { color: theme.text }]}>
                Describe what happened
              </Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder="Tell us what you were doing and what looked wrong..."
                placeholderTextColor={theme.textMuted}
                multiline
                maxLength={2000}
                style={[
                  styles.input,
                  {
                    color: theme.text,
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.border,
                  },
                ]}
              />
            </GlassCard>

            {/* Expandable Diagnostic Logs Preview */}
            <GlassCard contentStyle={styles.sectionCard}>
              <Pressable
                style={styles.logsToggle}
                onPress={() => setShowLogsPreview((v) => !v)}
              >
                <Ionicons name="terminal-outline" size={16} color={theme.primary} />
                <Text style={[styles.logsToggleText, { color: theme.text }]}>
                  Attached Diagnostic Logs ({capturedLogs.length} lines)
                </Text>
                <Ionicons
                  name={showLogsPreview ? 'chevron-up' : 'chevron-down'}
                  size={17}
                  color={theme.textMuted}
                />
              </Pressable>

              {showLogsPreview && (
                <View
                  style={[
                    styles.logsBox,
                    { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
                  ]}
                >
                  {capturedLogs.length === 0 ? (
                    <Text style={[styles.logLine, { color: theme.textMuted }]}>
                      No warnings or errors recorded yet.
                    </Text>
                  ) : (
                    capturedLogs.slice(-20).map((line, i) => (
                      <Text
                        key={`${i}-${line.slice(0, 12)}`}
                        style={[styles.logLine, { color: theme.textMuted }]}
                      >
                        {line}
                      </Text>
                    ))
                  )}
                </View>
              )}
            </GlassCard>
          </ScrollView>

          {/* Pinned Bottom Footer cleanly inside SafeArea */}
          <View style={[styles.footer, { borderTopColor: theme.glassBorder }]}>
            <Pressable
              style={[
                styles.submitBtn,
                { backgroundColor: theme.primary, opacity: submitting ? 0.65 : 1 },
              ]}
              disabled={submitting}
              onPress={handleSubmit}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="paper-plane" size={18} color="#FFFFFF" />
                  <Text style={styles.submitText}>Submit Issue Report</Text>
                </>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullRoot: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '900',
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 24,
  },
  shotCard: {
    flexDirection: 'row',
    gap: 14,
    padding: 14,
    alignItems: 'center',
  },
  shotThumb: {
    width: 86,
    height: 152,
    borderRadius: 12,
    backgroundColor: '#000',
  },
  shotTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  shotHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  shotSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  shotSwitchLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionCard: {
    padding: 16,
    gap: 10,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '800',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  input: {
    minHeight: 112,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  logsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logsToggleText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  logsBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 4,
    marginTop: 4,
  },
  logLine: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
});
