const { spawnSync } = require('child_process');

const variant = process.argv[2] || 'development';
console.log(`\n[SwipeVault] Running expo prebuild for APP_VARIANT=${variant}...\n`);

const result = spawnSync('npx', ['expo', 'prebuild', '--platform', 'android', '--clean'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, APP_VARIANT: variant },
});

process.exit(result.status ?? 1);
