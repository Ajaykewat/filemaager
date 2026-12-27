# SwipeVault — \$0 Production, Firebase, OTA & CI/CD Playbook

This guide explains every **100% FREE** production service wired into SwipeVault—from local side-by-side Release testing, to Firebase observability & push notifications, to automated GitHub Actions + Expo EAS deployment.

---

## 1. Zero-Cost Production Stack Overview (Great for Your Resume!)

| Production Need | Free Service Used | Free Tier Allowance |
| :--- | :--- | :--- |
| **Crash Reporting** | **Firebase Crashlytics** (Spark Plan) | Unlimited crash reports forever (\$0) |
| **App Performance Monitoring** | **Firebase Performance + EAS Observe** | Unlimited Firebase Perf + 10,000 MAU EAS Observe (\$0) |
| **Remote Beta APK Distribution** | **Firebase App Distribution + GitHub Releases** | Free up to **500 testers/project** (\$0) |
| **User Analytics** | **Google Analytics for Firebase** | Unlimited events & funnels forever (\$0) |
| **Update Push Notifications** | **Firebase Cloud Messaging (FCM)** | Unlimited push messages forever (\$0) |
| **In-App Update Banner & Flags** | **Firebase Remote Config** | Unlimited requests forever (\$0) |
| **Over-The-Air (OTA) JS Updates** | **Expo EAS Update** | Free up to **1,000 Monthly Active Users (MAU)** |
| **CI/CD Pipelines** | **GitHub Actions** | Unlimited (public repo) / 2,000 min/mo (private) |
| **Cloud Android APK/AAB Builds** | **Expo EAS Build** | 30 free builds/month (or unlimited local Gradle builds) |
| **Offline Database & Storage** | **SQLite (`expo-sqlite`) + Native Kotlin** | 100% on-device (\$0 backend hosting!) |

> **Need OTA beyond 1,000 MAU for \$0?** Start with **EAS Update** (already integrated via `expo-updates`). If SwipeVault grows past 1,000 active users, you can swap to open-source **[Hot Updater](https://gronxb.github.io/hot-updater/)** hosted on Cloudflare R2's 10 GB free tier!

---

## 2. Testing Release Mode Side-by-Side (Two Separate Apps on One Phone)

`app.config.ts` supports three isolated Android package IDs so **Dev** and **Release Beta** install side-by-side on the same Android phone without overwriting each other:

| Variant | App Name | Android Package ID | Command |
| :--- | :--- | :--- | :--- |
| **Dev** | `SwipeVault Dev` | `com.swipevault.filemanager.dev` | `npm run android` |
| **Beta (Release Test)** | `SwipeVault Beta` | `com.swipevault.filemanager.beta` | `npm run android:beta` |
| **Play Store Prod** | `SwipeVault` | `com.swipevault.filemanager` | `npm run build:android:aab` |

To test a **standalone Release APK locally** (minified, Hermes release bundle, no Metro server needed, \$0 cost):
```bash
npm run android:beta
```

---

## 3. Setting Up FREE Firebase Services (No Credit Card Needed)

All four Firebase services we integrated work on Firebase's **Spark (Free)** plan:

### Step 1: Create Your Free Firebase Project
1. Go to [https://console.firebase.google.com](https://console.firebase.google.com) and click **Create a project**.
2. Name it `SwipeVault` and **keep Google Analytics enabled** (free).
3. Select the **Spark (No-cost)** plan (no billing account required).

### Step 2: Register Your Android Apps
Inside Firebase Console -> Project Settings -> **Add app (Android)**:
- Register **`com.swipevault.filemanager`** (Production)
- (Optional) Register **`com.swipevault.filemanager.beta`** (Beta Release) and **`com.swipevault.filemanager.dev`** (Dev) inside the **same Firebase project** so one `google-services.json` covers all three variants!
- Download **`google-services.json`** and place it in the project root:
  ```text
  e:\AI_Projects\filemaager\google-services.json
  ```
  *(This file is gitignored so your keys stay private.)*

### Step 3: Enable Crashlytics, Remote Config & Messaging in Firebase Console
1. **Crashlytics:** Left sidebar -> **Run -> Crashlytics** -> click **Enable Crashlytics**.
2. **Remote Config (Free In-App Update Banner):** Left sidebar -> **Run -> Remote Config** -> upload/publish `remote_config.template.json` (or run `npx firebase-tools@latest deploy --only remoteconfig`).
   - Whenever you publish a new Play Store version (e.g., `1.1.0`), update `latest_app_version` to `"1.1.0"` in Firebase Console -> users tapping **Check for Updates** immediately see the Play Store update prompt!
3. **Push Notifications for New Updates (FCM):** Left sidebar -> **Engage -> Messaging** -> **Create your first campaign -> Firebase Notification messages**:
   - Target **Topic**: `app_updates` (SwipeVault automatically subscribes every user to `app_updates` and `all_users`!).
   - Send free update announcements to all users anytime with zero server code!

### Step 4: Rebuild to Activate Firebase
Once `google-services.json` is in place, `app.config.ts` automatically detects it and activates all 4 native Firebase plugins:
```bash
npm run android:beta
```

---

## 4. Connecting GitHub Actions CI/CD to Your Expo EAS & Play Store Account

### Step 1: Link Your Expo Account (Free)
```bash
npx eas-cli@latest login
npx eas-cli@latest init
```
Copy your **EAS Project ID** printed by `eas init` (UUID format) and create an access token at [https://expo.dev/settings/access-tokens](https://expo.dev/settings/access-tokens).

### Step 2: Add GitHub Repository Secrets
In your GitHub repo -> **Settings -> Secrets and variables -> Actions -> New repository secret**:

1. **`EXPO_TOKEN`** *(Required)* — Your Expo access token.
2. **`EAS_PROJECT_ID`** *(Required for OTA & EAS)* — Your Expo project UUID from `eas init`.
3. **`GOOGLE_SERVICES_JSON_BASE64`** *(Optional, for Firebase in CI builds)* — Run in PowerShell:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("google-services.json")) | Set-Clipboard
   ```
4. **`GOOGLE_PLAY_SERVICE_ACCOUNT_BASE64`** *(Optional, for automated Play Store submission)*:
   - In Google Play Console -> **Setup -> API access** -> create a Service Account with **Release Manager** permission -> download the JSON key, Base64-encode it, and store it as this secret.

### Step 3: Trigger Deployments from GitHub!
- **Every Push / PR:** `.github/workflows/ci.yml` runs TypeScript typecheck, ESLint, Jest unit tests, and Expo config validation automatically.
- **Instant Free OTA Update or Beta APK:** GitHub -> **Actions -> CD — Expo EAS OTA & Play Store Release -> Run workflow** -> choose:
  - `ota-preview` (pushes JS/UI update to Beta testers in ~60 seconds)
  - `ota-production` (pushes JS/UI update to Play Store users)
  - `build-beta-apk` (builds downloadable Release Beta APK)
  - `release-play-store` (builds signed `.aab` & submits to Google Play Internal Track)
- **Automated Tag Releases:** Pushing a git tag like `git tag v1.0.1 && git push origin v1.0.1` automatically runs tests, builds the production AAB, and submits it to Google Play!

---

## 5. Distributing Release APKs to Many Internal Testers (Firebase App Distribution — \$0 Free)

Firebase App Distribution is **100% free on the Spark Plan** and lets you distribute `SwipeVault Beta` (`com.swipevault.filemanager.beta`) to **up to 500 testers per project** (200 per tester group) via email invite or a shareable **Invite Link**!

### One-Time Setup (2 Minutes)
1. Open **Firebase Console → `swipevault-5add2` → Run / Release & Monitor → App Distribution** → select **`SwipeVault Beta` (`com.swipevault.filemanager.beta`)** → click **Get Started**.
2. Go to the **Testers & Groups** tab:
   - Click **Add group** → name it `Internal Testers` (alias: **`internal-testers`**).
   - Add tester emails (one-by-one or bulk CSV upload) **OR** click the **Invite links** tab → **New invite link** → select `internal-testers` so anyone with the link can self-register!
3. Sign in locally once with Firebase CLI:
   ```powershell
   npx -y firebase-tools@latest login
   ```

### Distribute a New Release APK in 1 Command
```powershell
npm run distribute:firebase
```
*(Or with custom release notes: `node scripts/distribute-firebase.js "Fixed video swipe smoothness"`)*

Firebase automatically emails every tester in `internal-testers` and pushes an instant update alert in Google's **Firebase App Tester** Android app.

### Automated Cloud Distribution from GitHub Actions
In GitHub → **Settings → Secrets and variables → Actions**, add:
- `GOOGLE_SERVICES_JSON_BASE64` — Base64 of `google-services.json`
- `FIREBASE_APP_ID_BETA` — `1:201351143835:android:10c6efc23052f98546813e`
- `FIREBASE_SERVICE_ACCOUNT_BASE64` — Base64 of a Google Cloud Service Account JSON with the **Firebase App Distribution Admin** role

Then run **Actions → `CD — Internal Tester Release APK (Free)` → Run workflow** to build the signed Release APK in the cloud, attach it to a GitHub Pre-Release, and auto-distribute to all testers in Firebase App Distribution!
