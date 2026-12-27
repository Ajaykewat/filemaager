import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import {
  flushCrashlyticsReports,
  getCrashlyticsDiagnostics,
  isFirebaseActive,
  isFirebaseConfiguredInBuild,
  logAnalyticsEvent,
  recordCrashlyticsError,
  sendTestFirebaseEvent,
  triggerTestCrashlyticsCrash,
} from '@/services/firebaseService';

interface LogEntry {
  id: string;
  time: string;
  text: string;
  kind: 'info' | 'success' | 'danger';
}

export default function CrashLabScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const firebaseConnected = isFirebaseActive() || isFirebaseConfiguredInBuild();
  const appVariant = String(Constants.expoConfig?.extra?.appVariant ?? 'development').toUpperCase();
  const packageId = Constants.expoConfig?.android?.package ?? 'com.swipevault.filemanager.beta';
  const version = Constants.expoConfig?.version ?? '1.0.0';

  const [didCrashLastTime, setDidCrashLastTime] = useState(false);
  const [hasUnsentReports, setHasUnsentReports] = useState(false);

  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 'init',
      time: new Date().toLocaleTimeString(),
      text: firebaseConnected
        ? `Firebase connected for ${packageId}`
        : 'Firebase not linked in this build (add google-services.json & rebuild).',
      kind: firebaseConnected ? 'success' : 'info',
    },
  ]);

  useEffect(() => {
    let active = true;
    getCrashlyticsDiagnostics()
      .then((diag) => {
        if (!active) return;
        setDidCrashLastTime(diag.didCrashPreviously);
        setHasUnsentReports(diag.hasUnsentReports);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const appendLog = (text: string, kind: LogEntry['kind'] = 'info') => {
    setLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        time: new Date().toLocaleTimeString(),
        text,
        kind,
      },
      ...prev.slice(0, 14),
    ]);
  };

  const handleNativeFatalCrash = () => {
    Alert.alert(
      'Force Native Fatal Crash?',
      'SwipeVault will intentionally crash immediately so Firebase Crashlytics captures a real fatal stack trace. Reopen the app right after to upload the report to Firebase Console.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Crash App Now',
          style: 'destructive',
          onPress: async () => {
            appendLog('Triggering native Crashlytics fatal crash...', 'danger');
            const ok = await triggerTestCrashlyticsCrash();
            if (!ok) {
              appendLog('Native Crashlytics unavailable in this build.', 'info');
            }
          },
        },
      ]
    );
  };

  const handleJsUnhandledError = () => {
    Alert.alert(
      'Force Unhandled JS Exception?',
      'Throws an unhandled JavaScript Error to test React Native JS crash capturing in Crashlytics.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Throw JS Error',
          style: 'destructive',
          onPress: () => {
            appendLog('Throwing unhandled JS exception...', 'danger');
            setTimeout(() => {
              throw new Error('SwipeVault Crash Lab: Intentional Unhandled JS Exception');
            }, 150);
          },
        },
      ]
    );
  };

  const handleNonFatalReport = async () => {
    await recordCrashlyticsError(
      new Error('SwipeVault Crash Lab: Non-fatal handled exception test'),
      'User tapped Send Non-Fatal Error inside Crash Lab'
    );
    appendLog('Logged non-fatal exception + breadcrumb to Crashlytics!', 'success');
  };

  const handleAnalyticsPing = async () => {
    const ok = await sendTestFirebaseEvent();
    await logAnalyticsEvent('swipevault_crash_lab_ping', {
      variant: appVariant,
      version,
    });
    appendLog(
      ok
        ? 'Sent Analytics event (swipevault_crash_lab_ping) + non-fatal health ping!'
        : 'Firebase Analytics unavailable in this build.',
      ok ? 'success' : 'info'
    );
  };

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <GlassBackdrop />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={[
            styles.closeBtn,
            { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
          ]}
          onPress={() => router.back()}
        >
          <Ionicons name="close" size={20} color={theme.text} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Crashlytics Test Lab</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Verify live Firebase crashes, non-fatals & analytics
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* Connection Status Card */}
        <GlassCard contentStyle={styles.statusCard}>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: firebaseConnected ? theme.success : theme.warning },
              ]}
            />
            <Text style={[styles.statusTitle, { color: theme.text }]}>
              {firebaseConnected ? 'Firebase Crashlytics Active' : 'Firebase Not Linked'}
            </Text>
          </View>
          <Text style={[styles.statusMeta, { color: theme.textSecondary }]}>
            Package: {packageId}
          </Text>
          <Text style={[styles.statusMeta, { color: theme.textMuted }]}>
            Variant: {appVariant} • Version: v{version}
          </Text>
          <Text
            style={[
              styles.statusMeta,
              {
                color: didCrashLastTime ? theme.success : theme.textMuted,
                marginTop: 4,
              },
            ]}
          >
            Previous session crashed: {didCrashLastTime ? 'YES (Report sent!)' : 'No'} • Pending
            queue: {hasUnsentReports ? 'Uploading' : 'Clear'}
          </Text>
        </GlassCard>

        <Pressable
          style={[
            styles.triggerBtn,
            { backgroundColor: theme.primarySoft, borderWidth: 1, borderColor: theme.primary },
          ]}
          onPress={async () => {
            await flushCrashlyticsReports();
            const diag = await getCrashlyticsDiagnostics();
            setDidCrashLastTime(diag.didCrashPreviously);
            setHasUnsentReports(diag.hasUnsentReports);
            appendLog('Flushed pending Crashlytics reports to Firebase servers.', 'success');
          }}
        >
          <Ionicons name="cloud-upload-outline" size={18} color={theme.primary} />
          <Text style={[styles.triggerTitle, { color: theme.text }]}>
            Flush & Upload Pending Crash Reports Now
          </Text>
        </Pressable>

        {/* Debug Dev Client Warning */}
        {__DEV__ && (
          <GlassCard
            style={{ borderColor: theme.warning }}
            contentStyle={styles.statusCard}
          >
            <View style={styles.statusRow}>
              <Ionicons name="warning" size={18} color={theme.warning} />
              <Text style={[styles.statusTitle, { color: theme.warning }]}>
                Debug Dev Client Active
              </Text>
            </View>
            <Text style={[styles.statusMeta, { color: theme.textSecondary }]}>
              In Debug mode (`npm run android`), Expo Dev Launcher intercepts native crashes to show a red error screen instead of terminating the process — so Firebase Crashlytics never receives a fatal crash report.
            </Text>
            <Text style={[styles.statusMeta, { color: theme.text, marginTop: 4 }]}>
              To unlock the Firebase Crashlytics Dashboard, run the standalone Beta Release build (`npm run android:beta`), tap Force Native Fatal Crash, and reopen the app once!
            </Text>
          </GlassCard>
        )}

        {/* Action Triggers */}
        <Text style={[styles.sectionLabel, { color: theme.text }]}>Crash & Event Triggers</Text>

        <GlassCard contentStyle={styles.triggerList}>
          <Pressable
            style={[styles.triggerBtn, { backgroundColor: theme.danger }]}
            onPress={handleNativeFatalCrash}
          >
            <Ionicons name="flame" size={20} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.triggerTitleWhite}>Force Native Fatal Crash</Text>
              <Text style={styles.triggerSubWhite}>
                Calls crashlytics.crash() — reopen app after crash to upload
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </Pressable>

          <Pressable
            style={[
              styles.triggerBtn,
              { backgroundColor: theme.dangerSoft, borderWidth: 1, borderColor: theme.danger },
            ]}
            onPress={handleJsUnhandledError}
          >
            <Ionicons name="warning" size={20} color={theme.danger} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.triggerTitle, { color: theme.text }]}>
                Force Unhandled JS Error
              </Text>
              <Text style={[styles.triggerSub, { color: theme.textSecondary }]}>
                Throws uncaught JS exception to test JS stack-trace capture
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.danger} />
          </Pressable>

          <Pressable
            style={[
              styles.triggerBtn,
              { backgroundColor: theme.warningSoft, borderWidth: 1, borderColor: theme.warning },
            ]}
            onPress={handleNonFatalReport}
          >
            <Ionicons name="bug" size={20} color={theme.warning} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.triggerTitle, { color: theme.text }]}>
                Send Non-Fatal Error + Breadcrumb
              </Text>
              <Text style={[styles.triggerSub, { color: theme.textSecondary }]}>
                Reports to Crashlytics Non-Fatals without closing the app
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.warning} />
          </Pressable>

          <Pressable
            style={[
              styles.triggerBtn,
              { backgroundColor: theme.successSoft, borderWidth: 1, borderColor: theme.success },
            ]}
            onPress={handleAnalyticsPing}
          >
            <Ionicons name="analytics" size={20} color={theme.success} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.triggerTitle, { color: theme.text }]}>
                Send Live Analytics Event
              </Text>
              <Text style={[styles.triggerSub, { color: theme.textSecondary }]}>
                Fires swipevault_crash_lab_ping to Google Analytics
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.success} />
          </Pressable>
        </GlassCard>

        {/* Step-by-Step Verification Instructions */}
        <GlassCard contentStyle={styles.guideCard}>
          <Text style={[styles.guideTitle, { color: theme.text }]}>
            How to View Your Crash Report
          </Text>
          <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
            1. Tap <Text style={{ fontWeight: '800', color: theme.text }}>Force Native Fatal Crash</Text> above.
          </Text>
          <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
            2. Reopen <Text style={{ fontWeight: '800', color: theme.text }}>SwipeVault Beta</Text> right away so Crashlytics uploads the report.
          </Text>
          <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
            3. Open Firebase Console → <Text style={{ fontWeight: '800', color: theme.text }}>Crashlytics</Text> → select <Text style={{ fontWeight: '800', color: theme.text }}>{packageId}</Text>. Reports appear within 2–5 minutes.
          </Text>
        </GlassCard>

        {/* Live Session Log */}
        <Text style={[styles.sectionLabel, { color: theme.text }]}>Diagnostic Log</Text>
        <GlassCard contentStyle={styles.logCard}>
          {logs.map((entry) => (
            <View key={entry.id} style={styles.logRow}>
              <Text style={[styles.logTime, { color: theme.textMuted }]}>{entry.time}</Text>
              <Text
                style={[
                  styles.logText,
                  {
                    color:
                      entry.kind === 'danger'
                        ? theme.danger
                        : entry.kind === 'success'
                          ? theme.success
                          : theme.textSecondary,
                  },
                ]}
              >
                {entry.text}
              </Text>
            </View>
          ))}
        </GlassCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  statusCard: {
    padding: 16,
    gap: 4,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  statusMeta: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  triggerList: {
    padding: 12,
    gap: 10,
  },
  triggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
  },
  triggerTitleWhite: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  triggerSubWhite: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    marginTop: 2,
  },
  triggerTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  triggerSub: {
    fontSize: 11,
    marginTop: 2,
  },
  guideCard: {
    padding: 16,
    gap: 6,
  },
  guideTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 2,
  },
  guideStep: {
    fontSize: 12,
    lineHeight: 18,
  },
  logCard: {
    padding: 14,
    gap: 8,
  },
  logRow: {
    gap: 2,
  },
  logTime: {
    fontSize: 10,
    fontWeight: '700',
  },
  logText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
