import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const env = { ...process.env, APP_ENV: 'staging', TOOLKIT_PROXY_SECRET: 'p'.repeat(40),
  STAGING_GATE_PASSWORD: 'example-test-password', API_INTERNAL_URL: 'https://api.invalid',
  NEXT_PUBLIC_SITE_URL: 'https://web.invalid', NEXT_PUBLIC_GUEST_TESTING: 'true',
  ALLOW_HOSTED_GUEST_TESTING: '1', NEXT_PUBLIC_ENFORCE_USAGE_LIMITS: '1', STAGING_GATE_ENABLED: '1' };
const run = (settings) => spawnSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/render-web.mjs', 'check'], { env: settings, encoding: 'utf8', windowsHide: true });
test('web startup explains each missing setting in one sentence without a stack', () => {
  for (const name of ['API_INTERNAL_URL', 'STAGING_GATE_PASSWORD', 'TOOLKIT_PROXY_SECRET', 'NEXT_PUBLIC_SITE_URL']) {
    const result = run({ ...env, [name]: '', RENDER_EXTERNAL_URL: '' });
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), `Set ${name} correctly in Render > toolkit-web > Environment, then redeploy.`);
    assert.equal(result.stdout, '');
  }
});
test('web startup derives the public URL from Render without manual input', () => {
  const result = run({ ...env, NEXT_PUBLIC_SITE_URL: '', RENDER_EXTERNAL_URL: 'https://assigned.onrender.com' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), 'Web startup configuration: OK');
});
