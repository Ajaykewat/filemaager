import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SwipeVaultNative } from 'swipevault-native';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import { buildWidgetStatusMessage } from '@/services/storageService';
import { sendTestCleanupReminder } from '@/services/reminderService';
import {
  isFirebaseActive,
  isFirebaseConfiguredInBuild,
  sendTestFirebaseEvent,
  triggerTestCrashlyticsCrash,
} from '@/services/firebaseService';
import { applyOtaUpdateNow, checkForAppUpdates } from '@/services/updateService';
import { triggerIssueReportModal } from '@/services/issueReportService';
import { formatBytes, formatRelativeDate, formatTime } from '@/utils/format';
import type { ReminderFrequency } from '@/types/media';

const FREQUENCIES: { id: ReminderFrequency; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'daily', label: 'Daily' },
  { id: 'every3days', label: 'Every 3 Days' },
  { id: 'weekly', label: 'Weekly' },
];

const THRESHOLDS = [75, 80, 85, 90];
const REMINDER_HOURS = [
  { hour: 9, label: '9:00 AM' },
  { hour: 13, label: '1:00 PM' },
  { hour: 19, label: '7:00 PM' },
  { hour: 22, label: '10:00 PM' },
];

export default function WidgetAndRemindersScreen() {
  const theme = useTheme();
  const storageStats = useAppStore((s) => s.storageStats);
  const junkScan = useAppStore((s) => s.junkScan);
  const reviewBin = useAppStore((s) => s.reviewBin);
  const cleanupHistory = useAppStore((s) => s.cleanupHistory);
  const settings = useAppStore((s) => s.settings);

  const updateSetting = useAppStore((s) => s.updateSetting);
  const syncWidgetNow = useAppStore((s) => s.syncWidgetNow);
  const showToast = useAppStore((s) => s.showToast);
  const showDialog = useAppStore((s) => s.showDialog);
  const adminUnlocked = useAppStore((s) => s.adminUnlocked);
  const unlockAdminMode = useAppStore((s) => s.unlockAdminMode);
  const lockAdminMode = useAppStore((s) => s.lockAdminMode);

  const [pinnedCount, setPinnedCount] = useState<number>(() =>
    SwipeVaultNative.getPinnedWidgetCount()
  );
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [adminModalVisible, setAdminModalVisible] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [verifyingAdmin, setVerifyingAdmin] = useState(false);

  const appVariant = String(Constants.expoConfig?.extra?.appVariant ?? 'development').toUpperCase();
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const firebaseReady = isFirebaseActive() || isFirebaseConfiguredInBuild();
  const showTestingTools = adminUnlocked;

  const handleUnlockAdmin = async () => {
    if (verifyingAdmin) return;
    setVerifyingAdmin(true);
    setAdminError(null);
    try {
      const ok = await unlockAdminMode(adminPasswordInput);
      if (ok) {
        setAdminModalVisible(false);
        setAdminPasswordInput('');
      } else {
        setAdminError('Invalid admin password');
      }
    } finally {
      setVerifyingAdmin(false);
    }
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setPinnedCount(SwipeVaultNative.getPinnedWidgetCount());
      }
    });
    return () => sub.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      setPinnedCount(SwipeVaultNative.getPinnedWidgetCount());
    }, [])
  );

  const usedPercent = Math.round(storageStats?.usedPercent ?? 0);
  const junkBytes = junkScan?.totalReclaimableBytes ?? 0;

  const widgetMessage = useMemo(() => {
    if (!storageStats) return 'Keep your phone fast — quick cleanup';
    return buildWidgetStatusMessage(storageStats, junkBytes, reviewBin.length);
  }, [storageStats, junkBytes, reviewBin.length]);

  const widgetStatusBadge =
    usedPercent >= 85 ? 'LOW SPACE' : usedPercent >= 70 ? 'CLEANUP DUE' : 'HEALTHY';

  const handlePinWidget = async () => {
    if (Platform.OS !== 'android') {
      showToast('Android Home-Screen Widget is available on Android devices');
      return;
    }

    const currentPinned = SwipeVaultNative.getPinnedWidgetCount();
    setPinnedCount(currentPinned);
    if (currentPinned > 0) {
      await syncWidgetNow();
      showDialog({
        title: 'Widget Already Added',
        message: `SwipeVault Storage & Cleaner is already on your Home Screen (${currentPinned} active widget${currentPinned > 1 ? 's' : ''}). We just refreshed it with your latest storage stats!`,
        icon: 'checkmark-circle',
        tone: 'success',
        buttons: [{ text: 'Got It' }],
      });
      return;
    }

    await syncWidgetNow();
    const accepted = await SwipeVaultNative.requestPinWidget();
    if (accepted) {
      showToast('Tap "Add" on the system dialog to place the widget!');
      setTimeout(() => {
        setPinnedCount(SwipeVaultNative.getPinnedWidgetCount());
      }, 1500);
      setTimeout(() => {
        setPinnedCount(SwipeVaultNative.getPinnedWidgetCount());
      }, 3500);
    } else {
      showDialog({
        title: 'Add Widget Manually',
        message:
          'Your launcher blocked automatic pinning. Long-press an empty area on your Home Screen -> tap Widgets -> select "SwipeVault Storage & Cleaner".',
        icon: 'apps',
        tone: 'primary',
        buttons: [{ text: 'Got It' }],
      });
    }
  };

  const handleSyncWidget = async () => {
    const synced = await syncWidgetNow();
    const count = SwipeVaultNative.getPinnedWidgetCount();
    setPinnedCount(count);
    showToast(
      synced && count > 0
        ? `Refreshed ${count} Home-Screen Widget${count > 1 ? 's' : ''}!`
        : 'Storage snapshot saved. Pin the widget to view it on your home screen.'
    );
  };

  const handleTestReminder = async () => {
    const sent = await sendTestCleanupReminder();
    showToast(
      sent
        ? 'Test cleanup reminder sent!'
        : 'Allow notification permission to test reminders'
    );
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const status = await checkForAppUpdates();
      if (status.otaAvailable) {
        showDialog({
          title: 'Instant OTA Update Ready',
          message: status.message,
          icon: 'cloud-download',
          tone: 'primary',
          buttons: [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Update & Restart',
              onPress: () => {
                applyOtaUpdateNow().catch(() => {});
              },
            },
          ],
        });
      } else if (status.storeUpdateAvailable) {
        showDialog({
          title: `Version ${status.latestStoreVersion} Available`,
          message: status.message,
          icon: 'sparkles',
          tone: 'primary',
          buttons: [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Open Play Store',
              onPress: () => {
                Linking.openURL(status.playStoreUrl).catch(() => {});
              },
            },
          ],
        });
      } else {
        showToast(status.message);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <GlassBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>Widget & Reminders</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Keep your phone fast with a live home-screen widget & smart cleanup alerts
          </Text>
        </View>

        {/* Live Android Home-Screen Widget Preview */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Android Home-Screen Widget
            </Text>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: pinnedCount > 0 ? theme.successSoft : theme.surfaceElevated,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  { color: pinnedCount > 0 ? theme.success : theme.textMuted },
                ]}
              >
                {pinnedCount > 0 ? `Active (${pinnedCount})` : 'Not Pinned Yet'}
              </Text>
            </View>
          </View>

          <View style={styles.widgetPreviewCard}>
            <View style={styles.widgetTopRow}>
              <View style={styles.widgetBrandGroup}>
                <Image
                  source={require('../../../assets/logo-badge.png')}
                  style={styles.widgetLogo}
                  contentFit="cover"
                />
                <Text style={styles.widgetBrand}>SwipeVault</Text>
              </View>
              <View style={styles.widgetBadge}>
                <Text style={styles.widgetBadgeText}>{widgetStatusBadge}</Text>
              </View>
            </View>

            <Text style={styles.widgetFreeSpace}>
              {storageStats ? `${formatBytes(storageStats.freeBytes)} free` : '-- free'}
            </Text>
            <Text style={styles.widgetSubDetail}>
              {storageStats
                ? `${formatBytes(storageStats.usedBytes)} used of ${formatBytes(
                    storageStats.totalBytes
                  )} (${usedPercent}%)`
                : 'Calculating device storage...'}
            </Text>

            <View style={styles.widgetProgressTrack}>
              <LinearGradient
                colors={['#6366F1', '#EC4899']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.widgetProgressFill, { width: `${Math.min(usedPercent, 100)}%` }]}
              />
            </View>

            <Text style={styles.widgetReminder} numberOfLines={1}>
              {widgetMessage}
            </Text>

            <View style={styles.widgetButtons}>
              <Pressable style={styles.widgetBtnPrimary} onPress={() => router.push('/')}>
                <Text style={styles.widgetBtnPrimaryText}>Swipe Clean</Text>
              </Pressable>
              <Pressable style={styles.widgetBtnSecondary} onPress={() => router.push('/storage')}>
                <Text style={styles.widgetBtnSecondaryText}>Clear Junk</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.widgetCtaRow}>
            <Pressable
              style={[
                styles.primaryCta,
                pinnedCount > 0
                  ? {
                      backgroundColor: theme.successSoft,
                      borderWidth: 1,
                      borderColor: theme.success,
                    }
                  : { backgroundColor: theme.primary },
              ]}
              onPress={handlePinWidget}
            >
              <Ionicons
                name={pinnedCount > 0 ? 'checkmark-circle' : 'add-circle'}
                size={18}
                color={pinnedCount > 0 ? theme.success : '#FFFFFF'}
              />
              <Text
                style={[
                  styles.primaryCtaText,
                  pinnedCount > 0 ? { color: theme.success } : null,
                ]}
              >
                {pinnedCount > 0
                  ? 'Widget Already on Home Screen'
                  : 'Pin Widget to Home Screen'}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.iconCta,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={handleSyncWidget}
            >
              <Ionicons name="refresh" size={19} color={theme.text} />
            </Pressable>
          </View>
        </View>

        {/* Scheduled Cleanup Reminders */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View style={[styles.cardIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="notifications" size={20} color={theme.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                Junk & Cache Reminder Schedule
              </Text>
              <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                Reminds you at {formatTime(settings.reminderHour, settings.reminderMinute)} offline
              </Text>
            </View>
          </View>

          <View style={styles.chipGrid}>
            {FREQUENCIES.map((freq) => {
              const active = settings.reminderFrequency === freq.id;
              return (
                <Pressable
                  key={freq.id}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceElevated,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                  onPress={() => updateSetting('reminderFrequency', freq.id)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {freq.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <Text style={[styles.subLabel, { color: theme.textSecondary }]}>
            Preferred Reminder Time (fires once at scheduled time)
          </Text>
          <View style={styles.chipGrid}>
            {REMINDER_HOURS.map((slot) => {
              const active = settings.reminderHour === slot.hour;
              return (
                <Pressable
                  key={slot.hour}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceElevated,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                  onPress={() => updateSetting('reminderHour', slot.hour)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {slot.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <Text style={[styles.subLabel, { color: theme.textSecondary }]}>
            Low-Storage Widget Warning Threshold
          </Text>
          <View style={styles.chipGrid}>
            {THRESHOLDS.map((pct) => {
              const active = settings.lowStorageThresholdPercent === pct;
              return (
                <Pressable
                  key={pct}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: active ? theme.danger : theme.surfaceElevated,
                      borderColor: active ? theme.danger : theme.border,
                    },
                  ]}
                  onPress={() => updateSetting('lowStorageThresholdPercent', pct)}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {pct}% Full
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {adminUnlocked && (
            <Pressable
              style={[
                styles.testNotifBtn,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
              onPress={handleTestReminder}
            >
              <Ionicons name="paper-plane-outline" size={16} color={theme.primary} />
              <Text style={[styles.testNotifText, { color: theme.text }]}>
                Test Cleanup Notification (fires in 3s)
              </Text>
            </Pressable>
          )}
        </View>

        {/* Swipe Experience Preferences */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: theme.text }]}>App Preferences</Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: theme.text }]}>Haptic Feedback</Text>
              <Text style={[styles.switchHint, { color: theme.textMuted }]}>
                Tactile vibration when swiping to delete, keep, or like
              </Text>
            </View>
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={(v) => updateSetting('hapticsEnabled', v)}
              trackColor={{ false: theme.surfaceMuted, true: theme.primary }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: theme.text }]}>Auto-Play Videos</Text>
              <Text style={[styles.switchHint, { color: theme.textMuted }]}>
                Silently loop videos in Swipe Deck & Reels mode
              </Text>
            </View>
            <Switch
              value={settings.autoPlayVideos}
              onValueChange={(v) => updateSetting('autoPlayVideos', v)}
              trackColor={{ false: theme.surfaceMuted, true: theme.primary }}
            />
          </View>

          {adminUnlocked && (
            <>
              <View style={[styles.divider, { backgroundColor: theme.border }]} />

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.switchLabel, { color: theme.text }]}>
                    Shake Phone to Report Issue
                  </Text>
                  <Text style={[styles.switchHint, { color: theme.textMuted }]}>
                    Admin only: shake on any screen to capture screenshot &amp; logs
                  </Text>
                </View>
                <Switch
                  value={settings.shakeToReportEnabled}
                  onValueChange={(v) => updateSetting('shakeToReportEnabled', v)}
                  trackColor={{ false: theme.surfaceMuted, true: theme.primary }}
                />
              </View>
            </>
          )}

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <Pressable
            style={[
              styles.testNotifBtn,
              { backgroundColor: theme.primarySoft, borderColor: theme.primary },
            ]}
            onPress={() => router.push('/vault')}
          >
            <Ionicons name="shield-checkmark-outline" size={16} color={theme.primary} />
            <Text style={[styles.testNotifText, { color: theme.primary }]}>
              Private Vault &amp; Security Posture
            </Text>
          </Pressable>

          {adminUnlocked && (
            <Pressable
              style={[
                styles.testNotifBtn,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
              onPress={() => triggerIssueReportModal()}
            >
              <Ionicons name="bug-outline" size={16} color={theme.primary} />
              <Text style={[styles.testNotifText, { color: theme.text }]}>
                Report an Issue (With Screenshot &amp; Logs)
              </Text>
            </Pressable>
          )}

          <Pressable
            style={[
              styles.testNotifBtn,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => router.push('/onboarding')}
          >
            <Ionicons name="sparkles-outline" size={16} color={theme.primary} />
            <Text style={[styles.testNotifText, { color: theme.text }]}>
              Replay Intro & Feature Tour
            </Text>
          </Pressable>
        </View>

        {/* App Version & Updates (Testing & Cloud Lab tools are strictly stripped from release builds) */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View style={[styles.cardIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons
                name={showTestingTools ? 'cloud-done-outline' : 'sparkles-outline'}
                size={20}
                color={theme.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {showTestingTools ? 'Developer Build & Cloud Testing' : 'App Updates'}
              </Text>
              <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                {showTestingTools
                  ? `v${appVersion} • ${appVariant} • Firebase ${firebaseReady ? 'Connected' : 'Ready'}`
                  : `SwipeVault v${appVersion}`}
              </Text>
            </View>
          </View>

          <Pressable
            style={[
              styles.testNotifBtn,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={handleCheckUpdate}
            disabled={checkingUpdate}
          >
            {checkingUpdate ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <>
                <Ionicons name="download-outline" size={16} color={theme.primary} />
                <Text style={[styles.testNotifText, { color: theme.text }]}>
                  Check for App Updates
                </Text>
              </>
            )}
          </Pressable>

          <Pressable
            style={[
              styles.testNotifBtn,
              adminUnlocked
                ? { backgroundColor: theme.successSoft, borderColor: theme.success }
                : { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
            onPress={() => {
              if (adminUnlocked) {
                lockAdminMode();
              } else {
                setAdminError(null);
                setAdminPasswordInput('');
                setAdminModalVisible(true);
              }
            }}
          >
            <Ionicons
              name={adminUnlocked ? 'lock-open-outline' : 'key-outline'}
              size={16}
              color={adminUnlocked ? theme.success : theme.textMuted}
            />
            <Text
              style={[
                styles.testNotifText,
                { color: adminUnlocked ? theme.success : theme.textSecondary },
              ]}
            >
              {adminUnlocked ? 'Admin Mode Active (Tap to Lock)' : 'Admin Access'}
            </Text>
          </Pressable>

          {showTestingTools && (
            <>
              <Pressable
                style={[
                  styles.testNotifBtn,
                  { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
                ]}
                onPress={() => router.push('/crash-lab')}
              >
                <Ionicons name="speedometer-outline" size={16} color={theme.danger} />
                <Text style={[styles.testNotifText, { color: theme.danger }]}>
                  Open Performance, Tester & Crash Lab
                </Text>
              </Pressable>

              {firebaseReady && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    style={[
                      styles.testNotifBtn,
                      {
                        flex: 1,
                        backgroundColor: theme.surfaceElevated,
                        borderColor: theme.border,
                      },
                    ]}
                    onPress={async () => {
                      const ok = await sendTestFirebaseEvent();
                      showToast(
                        ok
                          ? 'Sent Analytics ping & non-fatal log to Firebase!'
                          : 'Firebase not initialized on this runtime'
                      );
                    }}
                  >
                    <Ionicons name="analytics-outline" size={15} color={theme.success} />
                    <Text style={[styles.testNotifText, { color: theme.text, fontSize: 12 }]}>
                      Ping Analytics
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.testNotifBtn,
                      {
                        flex: 1,
                        backgroundColor: theme.dangerSoft,
                        borderColor: theme.danger,
                      },
                    ]}
                    onPress={() => {
                      showDialog({
                        title: 'Trigger Test Crash?',
                        message:
                          'This intentionally crashes the app once so you can verify the crash report in Firebase Crashlytics.',
                        icon: 'bug',
                        tone: 'danger',
                        buttons: [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Crash Now',
                            style: 'destructive',
                            onPress: () => {
                              triggerTestCrashlyticsCrash().catch(() => {});
                            },
                          },
                        ],
                      });
                    }}
                  >
                    <Ionicons name="bug-outline" size={15} color={theme.danger} />
                    <Text style={[styles.testNotifText, { color: theme.danger, fontSize: 12 }]}>
                      Test Crash
                    </Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </View>

        {/* Cleanup History Log */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Cleanups</Text>
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            {cleanupHistory.length === 0 ? (
              <Text style={[styles.emptyHistory, { color: theme.textMuted }]}>
                No cleanup sessions recorded yet. Swipe left on unused photos or run a junk scan
                to start tracking freed storage!
              </Text>
            ) : (
              cleanupHistory.slice(0, 8).map((rec, idx) => (
                <View
                  key={rec.id}
                  style={[
                    styles.historyRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  ]}
                >
                  <View style={[styles.historyDot, { backgroundColor: theme.successSoft }]}>
                    <Ionicons name="checkmark" size={14} color={theme.success} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.historyTitle, { color: theme.text }]}>
                      {rec.category} • {rec.filesDeleted} item{rec.filesDeleted === 1 ? '' : 's'}
                    </Text>
                    <Text style={[styles.historySub, { color: theme.textMuted }]}>
                      {formatRelativeDate(rec.createdAt)}
                    </Text>
                  </View>
                  <Text style={[styles.historyBytes, { color: theme.success }]}>
                    +{formatBytes(rec.bytesFreed)}
                  </Text>
                </View>
              ))
            )}
          </View>
        </View>
      </ScrollView>
      </SafeAreaView>

      {/* Password-Protected Admin Access Dialog */}
      {adminModalVisible && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.adminOverlay}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAdminModalVisible(false)}
          />
          <GlassCard
            strong
            borderRadius={24}
            style={styles.adminCardWrap}
            contentStyle={styles.adminCard}
          >
            <View style={[styles.adminIconHalo, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="key" size={24} color={theme.primary} />
            </View>
            <Text style={[styles.adminTitle, { color: theme.text }]}>Admin Access</Text>
            <Text style={[styles.adminSub, { color: theme.textSecondary }]}>
              Enter the admin password to unlock issue reporting, sharing, and diagnostics.
            </Text>
            <TextInput
              value={adminPasswordInput}
              onChangeText={(val) => {
                setAdminPasswordInput(val);
                setAdminError(null);
              }}
              placeholder="Admin password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              style={[
                styles.adminInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: adminError ? theme.danger : theme.border,
                },
              ]}
              onSubmitEditing={handleUnlockAdmin}
            />
            {adminError && (
              <Text style={[styles.adminError, { color: theme.danger }]}>{adminError}</Text>
            )}
            <View style={styles.adminActions}>
              <Pressable
                style={[styles.adminBtn, { backgroundColor: theme.surfaceElevated }]}
                onPress={() => setAdminModalVisible(false)}
              >
                <Text style={[styles.testNotifText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.adminBtn,
                  { backgroundColor: theme.primary, opacity: verifyingAdmin ? 0.6 : 1 },
                ]}
                disabled={verifyingAdmin}
                onPress={handleUnlockAdmin}
              >
                <Text style={[styles.testNotifText, { color: '#FFFFFF' }]}>
                  {verifyingAdmin ? 'Checking...' : 'Unlock'}
                </Text>
              </Pressable>
            </View>
          </GlassCard>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
    gap: 16,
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
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  widgetPreviewCard: {
    backgroundColor: '#0F172A',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#1E293B',
    padding: 16,
    gap: 6,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  widgetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  widgetBrandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  widgetLogo: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  widgetBrand: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '800',
  },
  widgetBadge: {
    backgroundColor: '#1E1B4B',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  widgetBadgeText: {
    color: '#A5B4FC',
    fontSize: 10,
    fontWeight: '800',
  },
  widgetFreeSpace: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  widgetSubDetail: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  widgetProgressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    overflow: 'hidden',
    marginTop: 6,
  },
  widgetProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  widgetReminder: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  widgetButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  widgetBtnPrimary: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#6366F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  widgetBtnSecondary: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  widgetBtnSecondaryText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '800',
  },
  widgetCtaRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryCta: {
    flex: 1,
    height: 48,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  iconCta: {
    width: 48,
    height: 48,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 1,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  divider: {
    height: 1,
  },
  testNotifBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    marginTop: 2,
  },
  testNotifText: {
    fontSize: 13,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchHint: {
    fontSize: 12,
    marginTop: 2,
  },
  emptyHistory: {
    fontSize: 13,
    lineHeight: 19,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  historyDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  historySub: {
    fontSize: 11,
    marginTop: 1,
  },
  historyBytes: {
    fontSize: 13,
    fontWeight: '800',
  },
  adminOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 60,
  },
  adminCardWrap: {
    width: '100%',
    maxWidth: 340,
  },
  adminCard: {
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  adminIconHalo: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  adminSub: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  adminInput: {
    width: '100%',
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
    marginTop: 4,
  },
  adminError: {
    fontSize: 12,
    fontWeight: '700',
  },
  adminActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  adminBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 14,
  },
});
