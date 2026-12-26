# SwipeVault — Production & Google Play Store Release Guide

SwipeVault is an **offline-first React Native (Expo SDK 58 + CNG)** file & media manager with an Instagram/Reels-style swipe triage feed, Batch Review Bin, full Android filesystem browser, native Android Home-Screen Widget, and local cleanup reminder notifications.

---

## 1. Local Development Build (Android)

Because SwipeVault includes custom native Kotlin code (`modules/swipevault-native` for All-Files Access, `StatFs` storage stats, recursive junk scanning, and the Android Home-Screen Widget), run a **development build** instead of Expo Go:

```bash
# Connect an Android phone (USB debugging on) or start an Android emulator
npm run android
```

To regenerate native Android files cleanly from `app.json` + `plugins/withSwipeVaultAndroid.js` at any time:

```bash
npx expo prebuild --platform android --clean
```

---

## 2. Production Play Store AAB Build

### Option A: Cloud Build via EAS (Recommended)

```bash
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --platform android --profile production
```

This outputs a signed `.aab` (Android App Bundle) ready to upload to Google Play Console (Internal Testing -> Production).

### Option B: Local Release AAB via Gradle

```bash
npx expo prebuild --platform android
cd android
./gradlew bundleRelease
```

---

## 3. Google Play Store Policy Checklist

### A. All-Files Access (`MANAGE_EXTERNAL_STORAGE`) Declaration
In **Play Console -> App Content -> All files access**:
1. Select **File management** as the core app functionality.
2. Explain clearly: *"SwipeVault is an offline file and media manager that allows users to browse internal storage directories (DCIM, Downloads, Documents, APKs, Archives), rename/create folders, detect empty folders and temp files, and batch-delete unused media to reclaim storage."*
3. Upload a short 30-second screen recording showing:
   - Granting All-Files Access in Android Settings
   - Browsing folders in the **Folders** tab
   - Running an offline storage scan and deleting temp junk / queued Review Bin files.

### B. Cache Cleaning Compliance
- SwipeVault clears its **own app cache** directly and cleans user-accessible junk (`.tmp`, `.log`, `.bak`, residual `.apk`, empty folders, unwanted media).
- For **other apps' private caches**, SwipeVault opens Android's native **Settings -> Storage** screen via `ACTION_INTERNAL_STORAGE_SETTINGS` (100% compliant with Google Play's Device & Network Abuse policy).

### C. Data Safety Form (Offline-Only Privacy)
- **Does your app collect or share any of the required user data types?** -> **No**
- All bookmarks, likes, Review Bin queues, cleanup logs, and reminder schedules are stored strictly on-device in SQLite (`swipevault.db`). Zero servers, zero telemetry, zero network calls required.

---

## 4. Testing the Android Home-Screen Widget & Reminders

1. Open the **Widget** tab inside SwipeVault.
2. Tap **Pin Widget to Home Screen** (or long-press your Android launcher -> Widgets -> **SwipeVault Storage & Cleaner**).
3. Tap **Swipe Clean** on the widget -> opens the Swipe Feed directly via deep link `swipevault://`.
4. Tap **Clear Junk** on the widget -> opens the Storage Dashboard directly via deep link `swipevault://storage`.
5. Tap **Send Test Cleanup Reminder** to test the local `cleanup-reminders` notification channel.
