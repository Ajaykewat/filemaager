import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { Observe, ObserveRoot, useObserve } from 'expo-observe';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { ToastBanner } from '@/components/ToastBanner';
import { AppDialogModal } from '@/components/AppDialogModal';
import { AnimatedSplash } from '@/components/AnimatedSplash';
import { IssueReportModal } from '@/components/IssueReportModal';
import { initFirebaseServices, logScreenView } from '@/services/firebaseService';
import { getAppJsStartTime, recordTimingMetric } from '@/services/perfService';
import { addDiagnosticLog, installDiagnosticLogCapture } from '@/services/diagnosticLogger';
import '@/services/reminderService';

SplashScreen.preventAutoHideAsync().catch(() => {});
installDiagnosticLogCapture();

// Configure EAS Observe at module scope before any screen mounts (FREE up to 10K MAU)
try {
  Observe.configure({
    environment: String(Constants.expoConfig?.extra?.appVariant ?? 'development'),
    dispatchingEnabled: true,
    dispatchInDebug: false,
    integrations: {
      'expo-router': true,
      'expo-image': true,
      'react-native-reanimated': true,
    },
  });
} catch {
  // Safe fallback in test/web environments
}

function RootLayout() {
  const theme = useTheme();
  const pathname = usePathname();
  const { markInteractive } = useObserve();
  const initialized = useAppStore((s) => s.initialized);
  const hasCompletedOnboarding = useAppStore((s) => s.settings.hasCompletedOnboarding);
  const initialize = useAppStore((s) => s.initialize);
  const refreshStorage = useAppStore((s) => s.refreshStorage);
  const refreshAllFilesPermission = useAppStore((s) => s.refreshAllFilesPermission);

  const [splashDone, setSplashDone] = useState(false);
  const redirectedRef = useRef(false);
  const markedInteractiveRef = useRef(false);
  const captureTargetRef = useRef<React.ComponentRef<typeof View> | null>(null);

  useEffect(() => {
    // Hand off seamlessly from native static splash into our custom AnimatedSplash overlay
    SplashScreen.hideAsync().catch(() => {});
    initialize().catch(() => {});
    initFirebaseServices().catch(() => {});

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshAllFilesPermission();
        refreshStorage().catch(() => {});
      }
    });

    const notifSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const targetRoute = response.notification.request.content.data?.route;
      if (typeof targetRoute === 'string') {
        if (targetRoute === '/storage') {
          router.push('/storage');
        } else if (targetRoute === '/cleanup') {
          router.push('/cleanup');
        } else {
          router.push('/');
        }
      }
    });

    return () => {
      appSub.remove();
      notifSub.remove();
    };
  }, [initialize, refreshAllFilesPermission, refreshStorage]);

  useEffect(() => {
    if (initialized && !hasCompletedOnboarding && !redirectedRef.current) {
      redirectedRef.current = true;
      router.replace('/onboarding');
    }
  }, [initialized, hasCompletedOnboarding]);

  useEffect(() => {
    if (pathname) {
      addDiagnosticLog('INFO', `Navigated to ${pathname}`);
      logScreenView(pathname).catch(() => {});
    }
  }, [pathname]);

  const handleSplashFinish = useCallback(() => {
    setSplashDone(true);
    if (!markedInteractiveRef.current) {
      markedInteractiveRef.current = true;
      const bootMs = Date.now() - getAppJsStartTime();
      recordTimingMetric('app.boot_to_interactive', bootMs, {
        onboardingDone: hasCompletedOnboarding,
      });
      try {
        markInteractive({
          params: {
            variant: String(Constants.expoConfig?.extra?.appVariant ?? 'development'),
            onboardingDone: hasCompletedOnboarding,
          },
        });
      } catch {
        // non-fatal
      }
    }
  }, [hasCompletedOnboarding, markInteractive]);

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.background }]}>
      <SafeAreaProvider>
        <View ref={captureTargetRef} collapsable={false} style={styles.root}>
          <StatusBar style={splashDone && theme.mode === 'light' ? 'dark' : 'light'} />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: theme.background },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="onboarding"
              options={{
                headerShown: false,
                gestureEnabled: false,
                animation: 'fade',
              }}
            />
            <Stack.Screen
              name="review-bin"
              options={{
                presentation: 'modal',
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="crash-lab"
              options={{
                presentation: 'modal',
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="vault"
              options={{
                presentation: 'modal',
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="smart-cleaner"
              options={{
                presentation: 'modal',
                headerShown: false,
              }}
            />
          </Stack>
          <ToastBanner />
          <AppDialogModal />
          {!splashDone && (
            <AnimatedSplash appReady={initialized} onFinish={handleSplashFinish} />
          )}
        </View>
        <IssueReportModal
          captureTargetRef={captureTargetRef}
          currentRoute={pathname || '/'}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default ObserveRoot.wrap(RootLayout);

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
