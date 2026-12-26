import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { fetchRemoteUpdateConfig } from '@/services/firebaseService';

export interface AppUpdateStatus {
  currentVersion: string;
  otaAvailable: boolean;
  storeUpdateAvailable: boolean;
  forceUpdateRequired: boolean;
  latestStoreVersion: string;
  playStoreUrl: string;
  message: string;
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }
  return 0;
}

export async function checkForAppUpdates(): Promise<AppUpdateStatus> {
  const currentVersion = Constants.expoConfig?.version ?? '1.0.0';
  let otaAvailable = false;

  // 1. Check FREE EAS Update OTA channel (works in preview/production builds)
  if (!__DEV__ && Updates.isEnabled) {
    try {
      const check = await Updates.checkForUpdateAsync();
      otaAvailable = check.isAvailable;
    } catch {
      otaAvailable = false;
    }
  }

  // 2. Check FREE Firebase Remote Config for newer Play Store native release
  const remote = await fetchRemoteUpdateConfig();
  const storeUpdateAvailable = compareSemver(remote.latestVersion, currentVersion) > 0;
  const forceUpdateRequired = compareSemver(remote.minSupportedVersion, currentVersion) > 0;

  let message = `SwipeVault v${currentVersion} is up to date.`;
  if (otaAvailable) {
    message = 'An instant OTA update is ready to download and apply!';
  } else if (forceUpdateRequired || storeUpdateAvailable) {
    message = remote.updateBannerMessage;
  }

  return {
    currentVersion,
    otaAvailable,
    storeUpdateAvailable,
    forceUpdateRequired,
    latestStoreVersion: remote.latestVersion,
    playStoreUrl: remote.playStoreUrl,
    message,
  };
}

export async function applyOtaUpdateNow(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const res = await Updates.fetchUpdateAsync();
    if (res.isNew) {
      await Updates.reloadAsync();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
