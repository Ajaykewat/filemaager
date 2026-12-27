const fs = require('fs');
const path = require('path');
const pkg = require('./package.json');

const rawVariant = (process.env.APP_VARIANT || 'development').toLowerCase();
const APP_VARIANT =
  rawVariant === 'production' || rawVariant === 'preview' ? rawVariant : 'development';

const VARIANT_CONFIG = {
  development: {
    name: 'SwipeVault Beta',
    packageId: 'com.swipevault.filemanager.beta',
    scheme: 'swipevault-beta',
    adaptiveBg: '#1E1B4B',
  },
  preview: {
    name: 'SwipeVault Beta',
    packageId: 'com.swipevault.filemanager.beta',
    scheme: 'swipevault-beta',
    adaptiveBg: '#0F172A',
  },
  production: {
    name: 'SwipeVault',
    packageId: 'com.swipevault.filemanager',
    scheme: 'swipevault',
    adaptiveBg: '#0F172A',
  },
};

function resolveGoogleServicesFile(variant, expectedPackageId) {
  const rootDir = process.cwd();
  const candidates = [
    process.env.GOOGLE_SERVICES_JSON,
    path.resolve(rootDir, `firebase/google-services.${variant}.json`),
    path.resolve(rootDir, 'google-services.json'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      const packages = (parsed.client || []).map(
        (c) => c?.client_info?.android_client_info?.package_name
      );
      if (packages.includes(expectedPackageId)) {
        return candidate;
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return undefined;
}

const DEFAULT_EAS_PROJECT_ID = 'b615e752-02d7-4b92-9b91-3b95b599888e';
const DEFAULT_ANDROID_VERSION_CODE = 5;

module.exports = ({ config }) => {
  const current = VARIANT_CONFIG[APP_VARIANT];
  const googleServicesFile = resolveGoogleServicesFile(APP_VARIANT, current.packageId);
  const firebaseEnabled = Boolean(googleServicesFile);
  const easProjectId = process.env.EAS_PROJECT_ID || DEFAULT_EAS_PROJECT_ID;
  const parsedVersionCode = Number(process.env.APP_VERSION_CODE);
  const androidVersionCode =
    Number.isInteger(parsedVersionCode) && parsedVersionCode > 0
      ? parsedVersionCode
      : DEFAULT_ANDROID_VERSION_CODE;

  const plugins = [
    // Placed first because Expo executes config plugin mods in LIFO order,
    // ensuring our manifest fixes (tools:replace) run AFTER expo-notifications.
    './plugins/withSwipeVaultAndroid.js',
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 180,
        backgroundColor: '#090D16',
      },
    ],
    'expo-image',
    'expo-video',
    'expo-sharing',
    'expo-sqlite',
    'expo-background-task',
    'expo-observe',
    'expo-sensors',
    'expo-secure-store',
    [
      'expo-local-authentication',
      {
        faceIDPermission: 'Allow SwipeVault to unlock your Private Vault with Face ID.',
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission:
          'Allow SwipeVault to access your photos and videos for offline swipe cleanup and organization.',
        savePhotosPermission:
          'Allow SwipeVault to save and organize media into Gallery albums.',
        isAccessMediaLocationEnabled: true,
        granularPermissions: ['photo', 'video'],
      },
    ],
    [
      'expo-notifications',
      {
        color: '#6366F1',
        defaultChannel: 'cleanup-reminders',
      },
    ],
  ];

  // Activate free Firebase native plugins automatically once google-services.json is added
  if (firebaseEnabled) {
    plugins.push(
      '@react-native-firebase/app',
      '@react-native-firebase/crashlytics',
      '@react-native-firebase/analytics',
      '@react-native-firebase/perf',
      '@react-native-firebase/messaging'
    );
  }

  return {
    ...config,
    name: current.name,
    owner: 'devajays-team',
    slug: 'filemanager',
    scheme: current.scheme,
    version: pkg.version,
    orientation: 'portrait',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    runtimeVersion: {
      policy: 'appVersion',
    },
    updates: easProjectId
      ? {
          enabled: true,
          fallbackToCacheTimeout: 0,
          checkAutomatically: 'ON_LOAD',
          url: `https://u.expo.dev/${easProjectId}`,
        }
      : {
          enabled: false,
        },
    ios: {
      supportsTablet: true,
      bundleIdentifier: current.packageId,
      buildNumber: String(androidVersionCode),
      infoPlist: {
        NSPhotoLibraryUsageDescription:
          'SwipeVault needs access to your photos and videos so you can swipe to keep, bookmark, organize, and clean up storage offline.',
        NSPhotoLibraryAddUsageDescription:
          'SwipeVault saves your bookmarked and organized media into albums in your Gallery.',
        NSFaceIDUsageDescription:
          'SwipeVault uses Face ID to protect your Private Media Vault offline.',
      },
    },
    android: {
      package: current.packageId,
      versionCode: androidVersionCode,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      adaptiveIcon: {
        backgroundColor: current.adaptiveBg,
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
      permissions: [
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_MEDIA_VIDEO',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.MANAGE_EXTERNAL_STORAGE',
        'android.permission.POST_NOTIFICATIONS',
        'android.permission.RECEIVE_BOOT_COMPLETED',
      ],
    },
    web: {
      favicon: './assets/favicon.png',
      bundler: 'metro',
    },
    plugins,
    experiments: {
      typedRoutes: true,
    },
    extra: {
      appVariant: APP_VARIANT,
      firebaseEnabled,
      playStoreUrl: 'https://play.google.com/store/apps/details?id=com.swipevault.filemanager',
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
