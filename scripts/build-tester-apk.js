const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
const targetPackage = 'com.swipevault.filemanager.beta';
const appGradlePath = path.resolve(process.cwd(), 'android', 'app', 'build.gradle');

const hasGoogleServices = fs.existsSync(path.resolve(process.cwd(), 'google-services.json'));
const appConfig = require('../app.config.js')({ config: {} });
const expectedVersionCode = appConfig.android.versionCode;

let needsPrebuild = true;
if (fs.existsSync(appGradlePath)) {
  const gradleText = fs.readFileSync(appGradlePath, 'utf8');
  const hasPackage =
    gradleText.includes(`applicationId '${targetPackage}'`) ||
    gradleText.includes(`applicationId "${targetPackage}"`);
  const hasPerfIfFirebase = !hasGoogleServices || gradleText.includes('firebase-perf');
  const hasLatestVersionCode = gradleText.includes(`versionCode ${expectedVersionCode}`);
  if (hasPackage && hasPerfIfFirebase && hasLatestVersionCode) {
    needsPrebuild = false;
  }
}

if (needsPrebuild) {
  console.log('\n[SwipeVault] Preparing Android project for Beta Release APK...\n');
  const prebuild = spawnSync('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, APP_VARIANT: 'preview' },
  });
  if (prebuild.status !== 0) process.exit(prebuild.status ?? 1);
}

console.log('\n[SwipeVault] Building standalone shareable Beta Release APK...\n');
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const build = spawnSync(
  gradlew,
  ['app:assembleRelease', '--max-workers=2', '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a'],
  {
    cwd: path.resolve(process.cwd(), 'android'),
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, APP_VARIANT: 'preview' },
  }
);
if (build.status !== 0) process.exit(build.status ?? 1);

const sourceApk = path.resolve(
  process.cwd(),
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'release',
  'app-release.apk'
);
const outDir = path.resolve(process.cwd(), 'dist-apks');
fs.mkdirSync(outDir, { recursive: true });
const outApk = path.join(outDir, `SwipeVault-Beta-v${pkg.version}.apk`);
fs.copyFileSync(sourceApk, outApk);

const sizeMb = (fs.statSync(outApk).size / (1024 * 1024)).toFixed(1);
console.log(`\n[SwipeVault] Shareable Internal Tester APK ready (${sizeMb} MB):`);
console.log(`  ${outApk}\n`);
