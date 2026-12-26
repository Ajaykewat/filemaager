const { spawnSync } = require('child_process');

const variant = process.argv[2] || 'preview';
const buildMode = process.argv[3] || 'release';

console.log(
  `\n[SwipeVault] Preparing standalone Android build (APP_VARIANT=${variant}, variant=${buildMode})...\n`
);

const prebuild = spawnSync('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, APP_VARIANT: variant },
});

if (prebuild.status !== 0) {
  process.exit(prebuild.status ?? 1);
}

const runArgs = ['expo', 'run:android', '--variant', buildMode];
const run = spawnSync('npx', runArgs, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, APP_VARIANT: variant },
});

process.exit(run.status ?? 1);
