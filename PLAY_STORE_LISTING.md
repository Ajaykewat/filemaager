# SwipeVault — Google Play Store Release & Compliance Kit

Everything you need to pass Google Play review smoothly on your **first submission** for `com.swipevault.filemanager`.

---

## 1. Free Hosted Privacy Policy URL (GitHub Pages — \$0)
We created [docs/privacy-policy.html](docs/privacy-policy.html).
1. Push to GitHub (`master`).
2. Open your repo → **Settings → Pages → Build and deployment**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `master` → Folder: **`/docs`** → click **Save**.
3. Your live HTTPS Privacy Policy URL for Google Play Console will be:
   ```text
   https://ajaykewat.github.io/filemaager/privacy-policy.html
   ```

---

## 2. Play Store Listing Copy (Ready to Paste)

- **App Name:** `SwipeVault — Swipe Photo Cleaner & File Manager`
- **Short Description (79/80 chars):**
  `Swipe photos & videos like Reels to clean storage, manage folders & lock media.`
- **Full Description:**
  > Free up gigabytes of phone storage in minutes with **SwipeVault** — the modern, 100% offline-first file manager and Instagram Reels-style photo & video cleaner.
  >
  > **Key Features**
  > - **Scroll & Swipe Cleaner:** Browse photos and videos vertically like Reels with a 2-way album filmstrip ribbon. Swipe **left** to queue for deletion, swipe **right** to keep, double-tap to **Like**, **Bookmark**, or save to Gallery albums.
  > - **Safe Batch Review Bin:** Never delete by mistake. Every left-swipe goes into an undoable Review Bin so you review and free space in one confirmed batch.
  > - **Full Offline File Manager:** Browse Internal Storage, DCIM, Downloads, Documents, APKs, and archives. Create folders, rename, preview, share, or delete cleanly.
  > - **Storage & Junk Cleaner:** Live storage meter, large video finder, temp junk & empty folder scanner, app cache cleaner, and 1-tap shortcut to Android System Storage.
  > - **Biometric + PIN Private Vault:** Lock sensitive photos & videos inside an isolated offline `.nomedia` sandbox protected by Fingerprint/Face Unlock and a salted Hardware Keystore PIN.
  > - **Live Home-Screen Widget & Reminders:** Pin a live storage & cleanup widget to your Android home screen and schedule offline cleanup reminders.
  >
  > **100% Private & Offline Media**
  > Your photos, videos, and files never leave your device.

---

## 3. Google Play Data Safety Form (Exact Answers)

| Question | Exact Answer |
| :--- | :--- |
| Does your app collect or share user data? | **Yes** (crash logs, diagnostics & voluntary bug reports only — **zero photos/videos/files** ever leave the device) |
| Is all data encrypted in transit? | **Yes** (HTTPS/TLS via Firebase & Expo Observe) |
| Do you provide a way for users to request data deletion? | **Yes** (Email `connect.techfactory@gmail.com` listed in Privacy Policy) |
| **App info and performance → Crash logs** | Collected • App functionality, Analytics • Not shared |
| **App info and performance → Diagnostics** | Collected • App functionality, Analytics • Not shared |
| **App activity → App interactions** | Collected • Analytics • Not shared |
| **Device or other IDs** | Collected (Firebase Installation ID for Crashlytics/FCM) • Analytics, App functionality • Not shared |
| **Photos and videos / Files and docs** | **NOT collected** (optional single-screen screenshot is sent ONLY when user explicitly triggers "Report an Issue" and leaves the screenshot toggle enabled) |

---

## 4. `MANAGE_EXTERNAL_STORAGE` (All-Files Access) Reviewer Declaration

Google Play strictly reviews `MANAGE_EXTERNAL_STORAGE`. On Play Console → **App content → All files access permission**:
- **Core Functionality:** Select **File management** (SwipeVault is a full device File Manager & Storage Cleaner).
- **Justification Summary (paste directly):**
  > SwipeVault's core purpose is a complete offline Android File Manager and Storage Cleanup utility. Users browse non-media directories (Downloads, Documents, APKs, ZIP archives, and custom user folders), create and rename folders, locate large files and empty directories, and reclaim storage offline. Standard MediaStore/SAF APIs do not provide full directory navigation, recursive junk/empty-folder scanning, or cross-directory file management required by a primary file manager.
- **Required 30-Second Reviewer Video Checklist (upload unlisted YouTube link):**
  1. Open **Folders** tab → tap **Grant All-Files Access** → toggle permission ON in Android Settings.
  2. Navigate into `Internal Storage → Download`, create a folder, rename it, and delete it.
  3. Open **Storage** tab → tap **Deep Scan** → show large files, APKs, and empty folders detected offline.

---

## 5. Production Release Signing & Submission Checklist

1. **Bump version before every Play Store release** in [app.config.js](app.config.js) (`version` + `android.versionCode` incremented by 1).
2. **Verify quality gates locally:**
   ```powershell
   npm run typecheck
   npm run lint
   npm test -- --ci
   ```
3. **Add GitHub Repo Secrets** (if building in CI):
   - `EXPO_TOKEN` (already set!)
   - `GOOGLE_SERVICES_JSON_BASE64` (Base64 of `google-services.json`)
   - `GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64` (for automatic Play Internal Track upload)
4. **Build Signed Production AAB (`com.swipevault.filemanager`):**
   - Via GitHub Actions: **Actions → `CD — Expo EAS OTA & Play Store Release` → `release-play-store`** (or push tag `git tag v1.0.0 && git push origin v1.0.0`).
   - Or directly via CLI:
     ```powershell
     npm run build:android:aab
     ```
5. **First Upload Rule on Google Play:** Upload your first `.aab` manually once in Play Console → **Testing → Internal testing** to initialize the track; every future release submits automatically via EAS Submit!
6. **Optional Post-Launch Hardening:** Enable **Firebase App Check (Google Play Integrity — Free 10,000 req/day)** in Firebase Console once your app's Play App Signing SHA-256 certificate is registered!
