const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const WINDOWS_CMAKE_FIX = `
    // Prevent Windows 260-char MAX_PATH failures in Ninja/CMake with React Native New Arch
    if (org.gradle.internal.os.OperatingSystem.current().isWindows()) {
        externalNativeBuild {
            cmake {
                buildStagingDirectory file("\${rootDir.toPath().root}sv_c")
            }
        }
        defaultConfig {
            externalNativeBuild {
                cmake {
                    arguments "-DCMAKE_OBJECT_PATH_MAX=240"
                }
            }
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
 * - Windows CMake staging directory + CMAKE_OBJECT_PATH_MAX fix for Ninja MAX_PATH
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

    return modConfig;
  });

  config = withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (!contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      modConfig.modResults.contents = contents.replace(
        /androidResources\s*\{[\s\S]*?\n\s*\}/,
        (match) => `${match}\n${WINDOWS_CMAKE_FIX}`
      );
    }
    return modConfig;
  });

  return config;
}

module.exports = withSwipeVaultAndroid;
