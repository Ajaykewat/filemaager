import React, { useEffect } from 'react';
import { AppState, StyleSheet } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { ToastBanner } from '@/components/ToastBanner';
import '@/services/reminderService';

export default function RootLayout() {
  const theme = useTheme();
  const initialize = useAppStore((s) => s.initialize);
  const refreshStorage = useAppStore((s) => s.refreshStorage);
  const refreshAllFilesPermission = useAppStore((s) => s.refreshAllFilesPermission);

  useEffect(() => {
    initialize().catch(() => {});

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

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.background }]}>
      <SafeAreaProvider>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="review-bin"
            options={{
              presentation: 'modal',
              headerShown: false,
            }}
          />
        </Stack>
        <ToastBanner />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
