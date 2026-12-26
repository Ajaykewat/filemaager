import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

export interface RemoteUpdateConfig {
  latestVersion: string;
  minSupportedVersion: string;
  updateBannerMessage: string;
  playStoreUrl: string;
  fetchedFromFirebase: boolean;
}

const DEFAULT_REMOTE_CONFIG: RemoteUpdateConfig = {
  latestVersion: Constants.expoConfig?.version ?? '1.0.0',
  minSupportedVersion: '1.0.0',
  updateBannerMessage: 'A new version of SwipeVault is ready on Google Play!',
  playStoreUrl:
    (Constants.expoConfig?.extra?.playStoreUrl as string) ??
    'https://play.google.com/store/apps/details?id=com.swipevault.filemanager',
  fetchedFromFirebase: false,
};

let firebaseReady = false;
let initializedOnce = false;

export function isFirebaseConfiguredInBuild(): boolean {
  return Boolean(Constants.expoConfig?.extra?.firebaseEnabled);
}

export function isFirebaseActive(): boolean {
  return firebaseReady;
}

/**
 * Safely initializes FREE Firebase Spark-plan production services:
 * - Crashlytics (native + JS crash reporting)
 * - Google Analytics (screen & cleanup funnel metrics)
 * - Firebase Cloud Messaging (free push notifications for new app updates)
 * - Firebase Remote Config (free cloud version checks & update banners)
 *
 * Gracefully no-ops until google-services.json is added so local dev/CI builds never fail.
 */
export async function initFirebaseServices(): Promise<boolean> {
  if (initializedOnce) return firebaseReady;
  initializedOnce = true;

  if (Platform.OS === 'web' || !isFirebaseConfiguredInBuild()) {
    firebaseReady = false;
    return false;
  }

  try {
    const appMod = await import('@react-native-firebase/app');
    if (appMod.getApps().length === 0) {
      firebaseReady = false;
      return false;
    }

    const app = appMod.getApp();
    firebaseReady = true;

    // 1. Crashlytics
    try {
      const crashMod = await import('@react-native-firebase/crashlytics');
      const crashlytics = crashMod.getCrashlytics(app);
      await crashMod.setCrashlyticsCollectionEnabled(crashlytics, true);
      await crashMod.setAttributes(crashlytics, {
        app_variant: String(Constants.expoConfig?.extra?.appVariant ?? 'development'),
        app_version: String(Constants.expoConfig?.version ?? '1.0.0'),
      });
    } catch {
      // ignore if native crashlytics not linked
    }

    // 2. Firebase Cloud Messaging (FCM) — subscribe to free update announcement topics
    try {
      const msgMod = await import('@react-native-firebase/messaging');
      const messaging = msgMod.getMessaging(app);
      await msgMod.subscribeToTopic(messaging, 'all_users');
      await msgMod.subscribeToTopic(messaging, 'app_updates');

      // Show foreground FCM notifications via local notification banner
      msgMod.onMessage(messaging, async (remoteMessage) => {
        const title = remoteMessage.notification?.title ?? 'SwipeVault Update';
        const body =
          remoteMessage.notification?.body ?? 'Open SwipeVault to see what’s new.';
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data: remoteMessage.data ?? { route: '/cleanup' },
          },
          trigger: null,
        });
      });
    } catch {
      // ignore if FCM unavailable
    }

    return true;
  } catch {
    firebaseReady = false;
    return false;
  }
}

export async function logAnalyticsEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): Promise<void> {
  if (!firebaseReady || Platform.OS === 'web') return;
  try {
    const analyticsMod = await import('@react-native-firebase/analytics');
    const analytics = analyticsMod.getAnalytics();
    analyticsMod.logEvent(analytics, eventName as never, params);
  } catch {
    // non-fatal
  }
}

export async function logScreenView(screenName: string): Promise<void> {
  if (!firebaseReady || Platform.OS === 'web') return;
  try {
    const analyticsMod = await import('@react-native-firebase/analytics');
    const analytics = analyticsMod.getAnalytics();
    analyticsMod.logEvent(analytics, 'screen_view', {
      screen_name: screenName,
      screen_class: screenName,
    });
  } catch {
    // non-fatal
  }
}

export async function recordCrashlyticsError(error: Error, context?: string): Promise<void> {
  if (!firebaseReady || Platform.OS === 'web') return;
  try {
    const crashMod = await import('@react-native-firebase/crashlytics');
    const crashlytics = crashMod.getCrashlytics();
    if (context) {
      crashMod.log(crashlytics, context);
    }
    crashMod.recordError(crashlytics, error);
  } catch {
    // non-fatal
  }
}

export async function triggerTestCrashlyticsCrash(): Promise<boolean> {
  if (!firebaseReady || Platform.OS === 'web') return false;
  try {
    const crashMod = await import('@react-native-firebase/crashlytics');
    const crashlytics = crashMod.getCrashlytics();
    crashMod.log(crashlytics, 'Manual Beta test crash triggered from Widget & Services tab');
    crashMod.crash(crashlytics);
    return true;
  } catch {
    return false;
  }
}

export async function sendTestFirebaseEvent(): Promise<boolean> {
  if (!firebaseReady || Platform.OS === 'web') return false;
  try {
    const analyticsMod = await import('@react-native-firebase/analytics');
    const analytics = analyticsMod.getAnalytics();
    analyticsMod.logEvent(analytics, 'swipevault_health_ping' as never, {
      variant: String(Constants.expoConfig?.extra?.appVariant ?? 'beta'),
      version: String(Constants.expoConfig?.version ?? '1.0.0'),
    });
    const crashMod = await import('@react-native-firebase/crashlytics');
    const crashlytics = crashMod.getCrashlytics();
    crashMod.recordError(
      crashlytics,
      new Error('SwipeVault Beta non-fatal diagnostic verification')
    );
    return true;
  } catch {
    return false;
  }
}

export async function fetchRemoteUpdateConfig(): Promise<RemoteUpdateConfig> {
  if (!firebaseReady || Platform.OS === 'web') {
    return DEFAULT_REMOTE_CONFIG;
  }

  try {
    const rcMod = await import('@react-native-firebase/remote-config');
    const rc = rcMod.getRemoteConfig();
    await rcMod.fetchAndActivate(rc);
    return {
      latestVersion:
        rcMod.getString(rc, 'latest_app_version') || DEFAULT_REMOTE_CONFIG.latestVersion,
      minSupportedVersion:
        rcMod.getString(rc, 'min_supported_version') ||
        DEFAULT_REMOTE_CONFIG.minSupportedVersion,
      updateBannerMessage:
        rcMod.getString(rc, 'update_banner_message') ||
        DEFAULT_REMOTE_CONFIG.updateBannerMessage,
      playStoreUrl:
        rcMod.getString(rc, 'play_store_url') || DEFAULT_REMOTE_CONFIG.playStoreUrl,
      fetchedFromFirebase: true,
    };
  } catch {
    return DEFAULT_REMOTE_CONFIG;
  }
}
