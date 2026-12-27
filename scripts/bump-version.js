const fs = require('fs');
const path = require('path');

const bumpType = (process.argv[2] || 'minor').toLowerCase();
if (!['major', 'minor', 'patch'].includes(bumpType)) {
  console.error('Usage: node scripts/bump-version.js <major|minor|patch>');
  process.exit(1);
}

const root = process.cwd();
const pkgPath = path.join(root, 'package.json');
const appConfigPath = path.join(root, 'app.config.js');
const rcPath = path.join(root, 'remote_config.template.json');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const [major, minor, patch] = pkg.version.split('.').map((n) => Number(n) || 0);

let nextVersion = pkg.version;
if (bumpType === 'major') {
  nextVersion = `${major + 1}.0.0`;
} else if (bumpType === 'minor') {
  nextVersion = `${major}.${minor + 1}.0`;
} else {
  nextVersion = `${major}.${minor}.${patch + 1}`;
}

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

let appConfigText = fs.readFileSync(appConfigPath, 'utf8');
const match = appConfigText.match(/const DEFAULT_ANDROID_VERSION_CODE = (\d+);/);
const currentCode = match ? Number(match[1]) : 1;
const nextCode = currentCode + 1;
if (match) {
  appConfigText = appConfigText.replace(
    /const DEFAULT_ANDROID_VERSION_CODE = \d+;/,
    `const DEFAULT_ANDROID_VERSION_CODE = ${nextCode};`
  );
  fs.writeFileSync(appConfigPath, appConfigText, 'utf8');
}

if (fs.existsSync(rcPath)) {
  const rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
  if (rc.parameters?.latest_app_version?.defaultValue) {
    rc.parameters.latest_app_version.defaultValue.value = nextVersion;
    fs.writeFileSync(rcPath, `${JSON.stringify(rc, null, 2)}\n`, 'utf8');
  }
}

console.log(`[SwipeVault] Bumped (${bumpType}): v${major}.${minor}.${patch} (${currentCode}) -> v${nextVersion} (${nextCode})`);
