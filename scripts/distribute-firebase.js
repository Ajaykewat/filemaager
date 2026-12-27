const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
const apkPath = path.resolve(process.cwd(), 'dist-apks', `SwipeVault-Beta-v${pkg.version}.apk`);

function resolveBetaAppId() {
  if (process.env.FIREBASE_APP_ID_BETA) {
    return process.env.FIREBASE_APP_ID_BETA.trim();
  }
  const gsPath = path.resolve(process.cwd(), 'google-services.json');
  if (fs.existsSync(gsPath)) {
    const gs = JSON.parse(fs.readFileSync(gsPath, 'utf8'));
    const betaClient = (gs.client || []).find(
      (c) => c?.client_info?.android_client_info?.package_name === 'com.swipevault.filemanager.beta'
    );
    if (betaClient?.client_info?.mobilesdk_app_id) {
      return betaClient.client_info.mobilesdk_app_id;
    }
  }
  return '1:201351143835:android:10c6efc23052f98546813e';
}

if (!fs.existsSync(apkPath)) {
  console.log('[SwipeVault] Beta Release APK not found yet - building it first...\n');
  const build = spawnSync(process.execPath, ['scripts/build-tester-apk.js'], {
    stdio: 'inherit',
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const appId = resolveBetaAppId();
const notes =
  process.argv[2] ||
  `SwipeVault Beta v${pkg.version} - Release APK with Frosted Glass UI, Reels Swipe Feed, Crashlytics, and Performance Monitoring`;
const group = process.argv[3] || 'internal-testers';

// Write release notes to a temp file so spaces, '&', and punctuation never break Windows cmd.exe
const notesFile = path.join(os.tmpdir(), `swipevault-release-notes-${Date.now()}.txt`);
fs.writeFileSync(notesFile, notes, 'utf8');

console.log(`\n[SwipeVault] Uploading ${path.basename(apkPath)} to Firebase App Distribution...`);
console.log(`  App ID: ${appId}`);
console.log(`  Group:  ${group}\n`);

const cmd =
  process.platform === 'win32'
    ? `npx.cmd -y firebase-tools@latest appdistribution:distribute "${apkPath}" --app "${appId}" --groups "${group}" --release-notes-file "${notesFile}"`
    : `npx -y firebase-tools@latest appdistribution:distribute "${apkPath}" --app "${appId}" --groups "${group}" --release-notes-file "${notesFile}"`;

let status = 1;
try {
  const dist = spawnSync(cmd, {
    stdio: 'inherit',
    shell: true,
  });
  status = dist.status ?? 1;
} finally {
  try {
    fs.unlinkSync(notesFile);
  } catch {
    // ignore cleanup error
  }
}

if (status !== 0) {
  console.error('\n[SwipeVault] Upload failed. Make sure you have run:');
  console.error('  1) npx -y firebase-tools@latest login');
  console.error('  2) Enabled App Distribution once in Firebase Console -> Release & Monitor -> App Distribution');
  console.error('  3) Created the "internal-testers" group (or pass a group alias as the 2nd arg)\n');
  process.exit(status);
}
