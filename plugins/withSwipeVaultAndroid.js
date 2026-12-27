const {
  withAndroidManifest,
  withGradleProperties,
  withSettingsGradle,
} = require('@expo/config-plugins');

const WINDOWS_CMAKE_SETTINGS_FIX = `
// Prevent Windows 260-char MAX_PATH failures and clang++ LLVM OOM in Ninja/CMake across :app and RN C++ libraries
if (org.gradle.internal.os.OperatingSystem.current().isWindows()) {
  gradle.startParameter.maxWorkerCount = Math.min(gradle.startParameter.maxWorkerCount, 2)
  gradle.beforeProject { proj ->
    def applyCmakeShortPath = {
      proj.android.externalNativeBuild.cmake.buildStagingDirectory = new File(proj.rootDir.toPath().root.toFile(), "sv_c/\${proj.name}")
      proj.android.defaultConfig.externalNativeBuild.cmake.arguments(
        "-DCMAKE_OBJECT_PATH_MAX=240",
        "-DCMAKE_JOB_POOLS=compile=2",
        "-DCMAKE_JOB_POOL_COMPILE=compile",
        "-DCMAKE_JOB_POOL_LINK=compile"
      )
    }
    proj.plugins.withId("com.android.library", applyCmakeShortPath)
    proj.plugins.withId("com.android.application", applyCmakeShortPath)
  }
}
`;

/**
 * Configures Android manifest and Gradle settings required for a production offline
 * full file manager ready for Google Play Store release:
 * - requestLegacyExternalStorage for Android 10 compatibility
 * - allowBackup="false" to keep local review bin / file indexes private
 * - Explicit MANAGE_EXTERNAL_STORAGE permission for All-Files Access
 * - tools:ignore="ScopedStorage" so Play Store AAB lint passes cleanly
 * - Windows CMake short staging directory + CMAKE_OBJECT_PATH_MAX via gradle.beforeProject
 */
function withSwipeVaultAndroid(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const permissions = manifest['uses-permission'] ?? [];
    const hasManageStorage = permissions.some(
      (p) => p.$?.['android:name'] === 'android.permission.MANAGE_EXTERNAL_STORAGE'
    );

    if (!hasManageStorage) {
      permissions.push({
        $: {
          'android:name': 'android.permission.MANAGE_EXTERNAL_STORAGE',
          'tools:ignore': 'ScopedStorage',
        },
      });
    } else {
      for (const p of permissions) {
        if (p.$?.['android:name'] === 'android.permission.MANAGE_EXTERNAL_STORAGE') {
          p.$['tools:ignore'] = 'ScopedStorage';
        }
      }
    }
    manifest['uses-permission'] = permissions;

    const app = manifest.application?.[0];
    if (app?.$) {
      app.$['android:requestLegacyExternalStorage'] = 'true';
      app.$['android:allowBackup'] = 'false';
      app.$['android:preserveLegacyExternalStorage'] = 'true';
    }

    // Resolve manifest merger conflict between expo-notifications and @react-native-firebase/messaging
    const metaDataList = app?.['meta-data'] ?? [];
    for (const item of metaDataList) {
      const name = item?.$?.['android:name'];
      if (name === 'com.google.firebase.messaging.default_notification_channel_id') {
        item.$['tools:replace'] = 'android:value';
      } else if (name === 'com.google.firebase.messaging.default_notification_color') {
        item.$['tools:replace'] = 'android:resource';
      }
    }

    return modConfig;
  });

  config = withSettingsGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      modConfig.modResults.contents = `${contents}\n${WINDOWS_CMAKE_SETTINGS_FIX}`;
    }
    return modConfig;
  });

  config = withGradleProperties(config, (modConfig) => {
    const props = modConfig.modResults;
    const jvmIdx = props.findIndex(
      (item) => item.type === 'property' && item.key === 'org.gradle.jvmargs'
    );
    const jvmValue = '-Xmx3072m -XX:MaxMetaspaceSize=768m';
    if (jvmIdx >= 0) {
      props[jvmIdx].value = jvmValue;
    } else {
      props.push({ type: 'property', key: 'org.gradle.jvmargs', value: jvmValue });
    }
    return modConfig;
  });

  return config;
}

module.exports = withSwipeVaultAndroid;
