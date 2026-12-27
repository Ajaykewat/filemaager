const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const variant = process.argv[2] || 'development';
const buildMode = process.argv[3] || (variant === 'development' ? 'debug' : 'release');

const PACKAGE_IDS = {
  development: 'com.swipevault.filemanager.beta',
  preview: 'com.swipevault.filemanager.beta',
  production: 'com.swipevault.filemanager',
};

const targetPackage = PACKAGE_IDS[variant] || PACKAGE_IDS.development;
const appGradlePath = path.resolve(process.cwd(), 'android', 'app', 'build.gradle');

const hasGoogleServices = fs.existsSync(path.resolve(process.cwd(), 'google-services.json'));

let needsPrebuild = true;
if (fs.existsSync(appGradlePath)) {
  const gradleText = fs.readFileSync(appGradlePath, 'utf8');
  const hasPackage =
    gradleText.includes(`applicationId '${targetPackage}'`) ||
    gradleText.includes(`applicationId "${targetPackage}"`);
  const hasPerfIfFirebase = !hasGoogleServices || gradleText.includes('firebase-perf');
  if (hasPackage && hasPerfIfFirebase) {
    needsPrebuild = false;
  }
}

if (needsPrebuild) {
  console.log(
    `\n[SwipeVault] Switching native android/ project to APP_VARIANT=${variant} (${targetPackage})...\n`
  );
  const prebuild = spawnSync('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, APP_VARIANT: variant },
  });
  if (prebuild.status !== 0) {
    process.exit(prebuild.status ?? 1);
  }
} else {
  console.log(`\n[SwipeVault] Reusing android/ configured for ${targetPackage} (${buildMode})...\n`);
}

const runArgs = ['expo', 'run:android', '--variant', buildMode];
const run = spawnSync('npx', runArgs, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, APP_VARIANT: variant },
});

process.exit(run.status ?? 1);
